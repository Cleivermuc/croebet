import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { generateBoard, legalSettlementVertices, legalSetupRoadEdges } from "@croebet/shared/hexisland";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { readMatchReplay, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
import { advanceDeferredMatches, changeCasualSeat, commandMatch, createMatch, endTest, getRoomSync, inviteLobbyPlayer, listLobbies, listLobbyPlayers, listMatches, lobbyAction } from "../../dist/modules/matches/service.js";

async function account(pool, role) {
  const name = `Hex_${randomUUID().slice(0, 8)}`;
  const { rows: [{ id }] } = await pool.query(
    "insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id", [name, role],
  );
  const session = tokenHash(randomUUID());
  await pool.query(
    "insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",
    [session, id],
  );
  return [id, session];
}

test("HEXISLAND uses the native lobby, idempotent commands, rejoin and private projections", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Use um banco exclusivo de teste");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const host = await account(pool, "admin");
  const guest = await account(pool, "user");
  const regular = await account(pool, "user");
  const input = { requestId: randomUUID(), game: "hexisland", capacity: 2, options: { mode: "hexisland" } };
  await assert.rejects(createMatch(pool, ...host, { ...input, casual: true }), { code: "CASUAL_CONFIGURATION" });
  await assert.rejects(createMatch(pool, ...regular, { ...input, development: true }), { code: "GAME_TEST_FORBIDDEN" });
  await assert.rejects(createMatch(pool, ...host, { ...input, development: true, bots: 1 }), /Este jogo exige pessoas reais/);
  const lobby = await createMatch(pool, ...host, input);
  assert.equal(lobby.development, true);
  assert.ok((await listLobbies(pool, host[0])).testLobbies.some(room => room.code === lobby.code));
  await pool.query("update users set role='user' where id=$1", [host[0]]);
  await assert.rejects(listLobbyPlayers(pool, host[0], lobby.code, ""), { code: "GAME_TEST_FORBIDDEN" });
  await assert.rejects(lobbyAction(pool, ...host, lobby.code, "close", { commandId: randomUUID(), expectedVersion: lobby.version }),
    { code: "GAME_TEST_FORBIDDEN" });
  await pool.query("update users set role='admin' where id=$1", [host[0]]);
  for (const [game, options, capacity] of [["flip7", { mode: "classic" }, 2], ["solo", { mode: "single" }, 2]]) {
    await assert.rejects(createMatch(pool, ...host, { ...input, requestId: randomUUID(), game, options, capacity, development: true }),
      { code: "DEVELOPMENT_UNAVAILABLE" });
  }
  await assert.rejects(lobbyAction(pool, ...regular, lobby.code, "join", { commandId: randomUUID() }), { code: "NOT_FOUND" });
  assert.ok((await listLobbyPlayers(pool, host[0], lobby.code, "")).items.some(person => person.userId === guest[0]));
  const directory = await listLobbies(pool, regular[0]);
  assert.ok(![...directory.items, ...directory.testLobbies].some(room => room.id === lobby.id));
  await inviteLobbyPlayer(pool, ...host, lobby.code, guest[0]);
  await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
  assert.equal((await listLobbies(pool, guest[0])).testLobbies.length, 0);
  const joined = (await getRoomSync(pool, guest[0], lobby.code)).room;
  await assert.rejects(lobbyAction(pool, ...guest, lobby.code, "start", { commandId: randomUUID(), expectedVersion: joined.version }), { code: "GAME_TEST_FORBIDDEN" });
  for (const [userId] of [host, guest])
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, userId]);
  const read = (person, version = 0) => getRoomSync(pool, person[0], lobby.code, version);
  await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: (await read(host)).room.version });
  const { room } = await read(host);
  const actorId = room.participants.find(person => person.seat === room.state.turn).userId;
  const actor = actorId === host[0] ? host : guest;
  const other = actor === host ? guest : host;
  const board = generateBoard(room.state.boardSeed);
  const vertex = legalSettlementVertices({ ...room.state, board }, String(room.state.turn), true)[0];
  const inputCommand = {
    commandId: randomUUID(), expectedVersion: room.version,
    action: { type: "hexisland-move", move: { type: "buildSettlement", vertex } },
  };
  await assert.rejects(commandMatch(pool, ...other, lobby.code, inputCommand), { code: "NOT_YOUR_TURN" });
  assert.deepEqual(await commandMatch(pool, ...actor, lobby.code, inputCommand), { ok: true });
  assert.deepEqual(await commandMatch(pool, ...actor, lobby.code, inputCommand), { ok: true });
  const reconnect = await read(actor, room.version);
  assert.equal(reconnect.room.version, room.version + 1);
  assert.equal(reconnect.reset, true);
  assert.deepEqual(reconnect.frames, []);
  assert.equal(reconnect.room.state.buildings[vertex].owner, String(room.state.turn));
  const historyEntry = { type: "piece", player: room.state.turn, piece: "settlement" };
  assert.deepEqual(reconnect.room.state.log.at(-1), historyEntry);
  assert.ok(reconnect.room.state.players[room.state.turn].resources);
  assert.equal((await read(other)).room.state.players[room.state.turn].resources, null);
  await assert.rejects(getRoomSync(pool, null, lobby.code), { code: "NOT_FOUND" });
  const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
  const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
  assert.equal(replay.frames.length, 2);
  assert.deepEqual(replay.frames.at(-1).state.log.at(-1), historyEntry);
  assert.ok(replay.frames.every(frame => frame.state.viewer === null && frame.state.players.every(player => player.resources === null)));
  assert.ok(!(await listMatches(pool, regular[0])).items.some(match => match.id === lobby.id));
  assert.equal((await listLobbies(pool, guest[0])).testMatches.length, 0);
  await endTest(pool, ...host, lobby.code, { commandId: randomUUID(), expectedVersion: reconnect.room.version });
  assert.equal((await readOwnMatchReplay(pool, host[0], lobby.code, 0, 100)).match.development, true);
  assert.equal((await readOwnMatchReplay(pool, guest[0], lobby.code, 0, 100)).match.development, true);
  assert.equal((await pool.query("select 1 from game_match_archives where id=$1", [lobby.id])).rowCount, 0);
});

test("HEXISLAND: o host gerencia bots nas vagas e o motor joga com eles em uma sala Dev", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Use um banco exclusivo de teste");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const host = await account(pool, "developer");
  const guest = await account(pool, "user");
  const lobby = await createMatch(pool, ...host, {
    requestId: randomUUID(), game: "hexisland", capacity: 3, options: { mode: "hexisland" },
  });
  const change = (type, fields, expectedVersion) => ({ commandId: randomUUID(), expectedVersion, change: { type, ...fields } });
  const addBot = (name, version) => change("add", { settings: { kind: "bot", name } }, version);
  const edit = command => changeCasualSeat(pool, ...host, lobby.code, command);
  const read = async () => (await getRoomSync(pool, host[0], lobby.code)).room;
  const add = addBot("Atlas", lobby.version);
  await assert.rejects(changeCasualSeat(pool, ...guest, lobby.code, add), { code: "HOST_ONLY" });
  await assert.rejects(edit(change("add", { settings: { kind: "guest", name: "Local" } }, lobby.version)), { code: "INVALID_INPUT" });
  let room = await edit(add);
  assert.deepEqual(await edit(add), room);
  const bot = room.participants.find(person => person.bot);
  room = await edit(change("edit", { participantId: bot.userId, settings: { kind: "bot", name: "Nina" } }, room.version));
  assert.equal(room.participants.find(person => person.bot).displayName, "Nina");
  room = await edit(change("remove", { participantId: bot.userId }, room.version));
  assert.equal(room.participants.length, 1);
  await edit(addBot("Nina", room.version));
  await inviteLobbyPlayer(pool, ...host, lobby.code, guest[0]);
  room = await read();
  await assert.rejects(edit(addBot("Lua", room.version)), { code: "LOBBY_FULL" });
  room = await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
  for (const [userId] of [host, guest]) {
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",
      [randomUUID(), lobby.id, userId]);
  }
  await assert.rejects(lobbyAction(pool, ...host, lobby.code, "update", {
    commandId: randomUUID(), expectedVersion: room.version, capacity: 2, options: lobby.options, entryAmount: 0,
  }), { code: "LOBBY_FULL" });
  await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: room.version });
  room = await read();
  assert.equal(room.development, true);
  assert.equal(room.casual, undefined);
  assert.ok(room.state.players.some(player => player.name === "Nina" && player.kind === "normal"));
  await assert.rejects(edit(addBot("Lua", room.version)), { code: "LOBBY_CLOSED" });

  for (let attempt = 0; attempt < 4 && room.state.players[room.state.turn].kind === "human"; attempt++) {
    const actorId = room.participants.find(person => person.seat === room.state.turn).userId;
    const view = { ...room.state, board: generateBoard(room.state.boardSeed) };
    const seat = String(room.state.turn);
    const move = room.state.phase.step === "road"
      ? { type: "buildRoad", edge: legalSetupRoadEdges(view, room.state.phase.lastSettlement)[0] }
      : { type: "buildSettlement", vertex: legalSettlementVertices(view, seat, true)[0] };
    await commandMatch(pool, ...(actorId === host[0] ? host : guest), room.code, {
      commandId: randomUUID(), expectedVersion: room.version, action: { type: "hexisland-move", move },
    });
    room = await read();
  }
  assert.equal(room.state.players[room.state.turn].kind, "normal");
  await pool.query("update game_matches set updated_at=clock_timestamp()-interval '2 seconds' where id=$1", [lobby.id]);
  await advanceDeferredMatches(pool);
  const advanced = await read();
  assert.equal(advanced.version, room.version + 1);
  await endTest(pool, ...host, lobby.code, { commandId: randomUUID(), expectedVersion: advanced.version });
  const replay = await readOwnMatchReplay(pool, host[0], lobby.code, 0, 100);
  assert.equal(replay.match.development, true);
  assert.ok(replay.match.players.some(player => player.name === "Nina" && player.bot));
});
