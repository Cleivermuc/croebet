import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gameDefinitions } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { grantInitialBalance } from "../../dist/modules/economy/service.js";
import { readWallet } from "../../dist/modules/wallet/service.js";
import { advanceDeferredMatches, changeCasualSeat, commandMatch, createMatch, getRoomSync, listPersonalMatches, lobbyAction, proposeRematch } from "../../dist/modules/matches/service.js";
import { adedonhaDriver } from "../../dist/modules/games/adedonha/driver.js";
import { readMatchReplay } from "../../dist/modules/admin/match-history.js";
import { readRanking } from "../../dist/modules/rankings/service.js";

const categories = ["Nome", "Animal", "Lugar", "Comida"];
const endings = ["ana", "ena", "ino", "oca"];

async function setup(t, count) {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure banco exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  await pool.query("update games set enabled=true where module_id='adedonha'");
  const accounts = [];
  for (let index = 0; index < count; index++) {
    const name = `Adedonha_${randomUUID().replaceAll("-", "").slice(0, 10)}`, client = await pool.connect();
    try {
      await client.query("begin");
      const user = (await client.query("insert into users(username,display_name,password_hash) values($1,$1,'test') returning id", [name])).rows[0].id;
      await grantInitialBalance(client, user);
      const session = tokenHash(randomUUID());
      await client.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [session, user]);
      await client.query("commit");
      accounts.push([user, session]);
    } finally { client.release(); }
  }
  t.after(async () => {
    await pool.query("update games set enabled=false where module_id='adedonha'");
    await pool.end();
  });
  return { pool, accounts };
}

async function open({ pool, accounts }, options = {}, entryAmount = 5) {
  const lobby = await createMatch(pool, ...accounts[0], { requestId: randomUUID(), game: "adedonha", capacity: accounts.length,
    options: { mode: "adedonha", rounds: "1", categories, ...options }, entryAmount, bots: 0, onlyBots: false });
  for (const guest of accounts.slice(1)) await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
  for (const [user] of accounts) await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, user]);
  return lobby;
}
const read = async ({ pool }, code, person) => (await getRoomSync(pool, person?.[0] ?? null, code)).room;
/** Moves the stored deadline into the past instead of waiting for the clock. */
async function expire(context, code) {
  await context.pool.query(`update game_matches set state=jsonb_set(state,'{deadline}',to_jsonb(1)),updated_at=clock_timestamp()-interval '1 second' where code=$1`, [code]);
  await Promise.all([advanceDeferredMatches(context.pool), advanceDeferredMatches(context.pool)]);
}
async function start(context, lobby) {
  const { pool, accounts } = context, room = await read(context, lobby.code, accounts[0]);
  await lobbyAction(pool, ...accounts[0], lobby.code, "start", { commandId: randomUUID(), expectedVersion: room.version });
}
const send = (context, code, account, action, expectedVersion = 1) =>
  commandMatch(context.pool, ...account, code, { commandId: randomUUID(), expectedVersion, action });
const seatOf = (room, account) => room.participants.find(person => person.userId === account[0]).seat;

test("PostgreSQL Adedonha: beta aceita sala gratuita e rejeita entrada em Croins", async t => {
  const context = await setup(t, 3);
  await assert.rejects(open(context), { code: "ECONOMY_UNAVAILABLE" });
  const lobby = await open(context, {}, 0);
  assert.equal(lobby.beta, true);
  assert.equal(lobby.entryAmount, 0);
});

test("PostgreSQL Adedonha: sugestão da sala passa pelo host e não derruba o aceite da entrada", async t => {
  gameDefinitions.adedonha.beta = false;
  t.after(() => { gameDefinitions.adedonha.beta = true; });
  const context = await setup(t, 3), { pool, accounts } = context;
  const lobby = await open(context);
  await assert.rejects(lobbyAction(pool, ...(await setup(t, 1)).accounts[0], lobby.code, "suggest", { commandId: randomUUID(), name: "Cor" }), { code: "NOT_A_PARTICIPANT" });
  const idea = { commandId: randomUUID(), name: "Profissão" };
  const suggested = await lobbyAction(pool, ...accounts[1], lobby.code, "suggest", idea);
  assert.deepEqual(await lobbyAction(pool, ...accounts[1], lobby.code, "suggest", idea), suggested);
  assert.equal(suggested.options.ideas[0].name, "Profissão");
  await assert.rejects(lobbyAction(pool, ...accounts[2], lobby.code, "suggest", { commandId: randomUUID(), name: "profissao" }), { code: "IDEA_UNAVAILABLE" });
  assert.deepEqual((await listPersonalMatches(pool, accounts[0][0])).items.find(item => item.code === lobby.code)?.pendingIdeas?.map(item => item.name), ["Profissão"]);
  assert.equal((await listPersonalMatches(pool, accounts[1][0])).items.find(item => item.code === lobby.code)?.pendingIdeas, undefined);
  await assert.rejects(lobbyAction(pool, ...accounts[1], lobby.code, "review-idea", { commandId: randomUUID(), name: "Profissão", accept: true }), { code: "HOST_ONLY" });
  const updated = await lobbyAction(pool, ...accounts[0], lobby.code, "review-idea",
    { commandId: randomUUID(), name: "Profissão", accept: true });
  assert.deepEqual([updated.options.categories.at(-1), updated.options.ideas.length, updated.confirmedUserIds.length], ["Profissão", 0, 3]);
  assert.equal((await listPersonalMatches(pool, accounts[0][0])).items.find(item => item.code === lobby.code)?.pendingIdeas, undefined);
  await assert.rejects(lobbyAction(pool, ...accounts[0], lobby.code, "review-idea", { commandId: randomUUID(), name: "Profissão", accept: false }), { code: "IDEA_NOT_FOUND" });
});

test("PostgreSQL Adedonha: partida paga completa, comandos simultâneos, sigilo, prêmio, ranking e replay", async t => {
  gameDefinitions.adedonha.beta = false;
  t.after(() => { gameDefinitions.adedonha.beta = true; });
  const context = await setup(t, 3), { pool, accounts } = context;
  const lobby = await open(context), { code } = lobby;
  await start(context, lobby);
  for (const [user] of accounts) assert.deepEqual(await readWallet(pool, user), { balance: 25 });
  await expire(context, code);
  let room = await read(context, code, accounts[0]);
  assert.equal(room.state.phase, "answer");
  const { letter } = room.state, words = prefix => endings.map(ending => `${letter}${prefix}${ending}`);
  const answers = [words("a"), words("e").slice(0, 1), []];

  // Everyone types against the same version while another person stops the round.
  const drafts = accounts.map(account => send(context, code, account, { type: "adedonha-answers", seat: seatOf(room, account), round: 1,
    answers: answers[accounts.indexOf(account)] }, room.version));
  await Promise.all(drafts);
  assert.equal(JSON.stringify((await read(context, code, accounts[1])).state).includes(answers[0][1]), false);
  assert.equal(JSON.stringify((await read(context, code)).state).includes(answers[0][1]), false);
  await assert.rejects(send(context, code, accounts[1], { type: "adedonha-stop", seat: seatOf(room, accounts[1]), round: 1, answers: [...answers[1], "", "", ""] }), { code: "VERSION_CONFLICT" });
  await assert.rejects(send(context, code, accounts[1], { type: "adedonha-answers", seat: seatOf(room, accounts[0]), round: 1, answers: [] }), { code: "VERSION_CONFLICT" });
  await send(context, code, accounts[0], { type: "adedonha-stop", seat: seatOf(room, accounts[0]), round: 1, answers: answers[0] });
  await expire(context, code);

  room = await read(context, code, accounts[2]);
  assert.deepEqual([room.state.phase, room.state.words.length, room.state.words.some(word => word.own)], ["rate", 2, false]);
  assert.equal(room.state.reveal, null);
  await Promise.all(accounts.map(account => send(context, code, account, { type: "adedonha-rate", seat: seatOf(room, account), round: 1, category: 0, rejected: [] }, room.version)));
  room = await read(context, code);
  assert.deepEqual([room.state.phase, room.state.reveal.words.every(word => word.valid && word.favor === 2)], ["reveal", true]);
  for (let step = 0; step < 20 && room.status === "playing"; step++) { await expire(context, code); room = await read(context, code); }

  assert.deepEqual([room.status, room.state.phase, room.settlement], ["finished", "over", "paid"]);
  const winner = seatOf(room, accounts[0]);
  assert.deepEqual(room.state.winners, [winner]);
  assert.deepEqual(room.state.players.map(player => player.score).sort((a, b) => b - a), [40, 10, 0]);
  assert.deepEqual(await Promise.all(accounts.map(([user]) => readWallet(pool, user))), [{ balance: 40 }, { balance: 25 }, { balance: 25 }]);
  const game = (await pool.query("select game_id from game_matches where code=$1", [code])).rows[0].game_id;
  const replay = await readMatchReplay(pool, game, lobby.id, 0, 100);
  assert.ok(replay.frames.length > 5);
  for (const { state } of replay.frames) {
    assert.equal(state.answers, null);
    if (state.phase === "rate") assert.equal(JSON.stringify(state.words).includes("author"), false);
  }
  const ranking = await readRanking(pool, { category: "wins", period: "all", page: 1, limit: 100, game: "adedonha" }, accounts[0][0]);
  assert.equal(ranking.own?.value, 1);
});

test("PostgreSQL Adedonha: abaixo de três pessoas cancela, divide o pote e fica fora do ranking", async t => {
  gameDefinitions.adedonha.beta = false;
  t.after(() => { gameDefinitions.adedonha.beta = true; });
  const context = await setup(t, 4), { pool, accounts } = context;
  const lobby = await open(context), { code } = lobby;
  await start(context, lobby);
  await expire(context, code);
  const leave = async account => commandMatch(pool, ...account, code, { commandId: randomUUID(), expectedVersion: (await read(context, code, account)).version }, true);
  await leave(accounts[3]);
  let room = await read(context, code);
  assert.deepEqual([room.status, room.state.players.filter(player => player.kind === "human").length], ["playing", 3]);
  await assert.rejects(send(context, code, accounts[3], { type: "adedonha-answers", seat: seatOf(room, accounts[3]), round: 1, answers: [] }), { code: "PARTICIPATION_ENDED" });
  await leave(accounts[0]);
  room = await read(context, code);
  assert.deepEqual([room.status, room.state.phase, room.settlement], ["finished", "canceled", "paid"]);
  assert.deepEqual(await Promise.all(accounts.map(([user]) => readWallet(pool, user))), [{ balance: 25 }, { balance: 35 }, { balance: 35 }, { balance: 25 }]);
  const ranking = await readRanking(pool, { category: "wins", period: "all", page: 1, limit: 100, game: "adedonha" }, accounts[1][0]);
  assert.equal(ranking.own, null);
});

test("PostgreSQL Adedonha: revanches consultam até cinco partidas da sequência", async t => {
  const context = await setup(t, 3), { pool, accounts } = context;
  const recent = [];
  let lobby = await open(context, {}, 0);
  for (let index = 0; index < 6; index++) {
    await start(context, lobby);
    let room = await read(context, lobby.code, accounts[0]);
    recent.unshift([room.state.letter]);
    for (let step = 0; step < 20 && room.status === "playing"; step++) {
      await expire(context, lobby.code);
      room = await read(context, lobby.code, accounts[0]);
    }
    assert.equal(room.status, "finished");

    const previous = lobby;
    lobby = await proposeRematch(pool, ...accounts[0], previous.code, randomUUID());
    const { rows: [stored] } = await pool.query("select rematch_source_id from game_matches where id=$1", [lobby.id]);
    assert.equal(stored.rematch_source_id, previous.id);
    const client = await pool.connect();
    try {
      const setup = await adedonhaDriver.prepareSetup(client, { rematchSourceId: stored.rematch_source_id, setup: [], options: lobby.options });
      assert.deepEqual(setup.content, recent.slice(0, 5));
    } finally { client.release(); }

    for (const guest of accounts.slice(1)) await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
    for (const [user] of accounts) await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, user]);
  }
  await start(context, lobby);
  assert.equal((await read(context, lobby.code, accounts[0])).state.phase, "draw");
});

test("PostgreSQL Adedonha: sala Beta inicia com um humano e dois bots e publica um preenchimento", async t => {
  const context = await setup(t, 1), { pool, accounts } = context;
  let lobby = await createMatch(pool, ...accounts[0], { requestId: randomUUID(), game: "adedonha", capacity: 3,
    options: { mode: "adedonha", rounds: "1", categories }, entryAmount: 0, bots: 0, onlyBots: false });
  for (const name of ["Bot 1", "Bot 2"]) {
    lobby = await changeCasualSeat(pool, ...accounts[0], lobby.code, { commandId: randomUUID(), expectedVersion: lobby.version,
      change: { type: "add", settings: { kind: "bot", name } } });
  }
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",
    [randomUUID(), lobby.id, accounts[0][0]]);
  await start(context, lobby);
  await expire(context, lobby.code);
  const before = await read(context, lobby.code, accounts[0]);
  assert.deepEqual(before.state.players.map(player => [player.bot, player.filled]), [[undefined, 0], [true, 0], [true, 0]]);
  await pool.query(`update game_matches set state=jsonb_set(state,'{botMoves,0,at}',to_jsonb(1)),
    updated_at=clock_timestamp()-interval '1 second' where id=$1`, [lobby.id]);
  await advanceDeferredMatches(pool);
  const after = await read(context, lobby.code, accounts[0]);
  assert.equal(after.version, before.version + 1);
  assert.equal(after.state.players.reduce((sum, player) => sum + player.filled, 0), 1);
  assert.deepEqual(after.state.answers, ["", "", "", ""]);
  await send(context, lobby.code, accounts[0], { type: "adedonha-stop", seat: 0, round: 1,
    answers: endings.map(ending => after.state.letter + ending) }, after.version);
  assert.equal((await read(context, lobby.code, accounts[0])).state.stopper, 0);
});
