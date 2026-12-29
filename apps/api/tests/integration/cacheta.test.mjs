import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cachetaDefaults } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { createMatch, lobbyAction, commandMatch, getRoomSync } from "../../dist/modules/matches/service.js";

test("PostgreSQL Cacheta: duas contas, compra concorrente, projeções e reconexão",async t=>{
  assert.ok(process.env.TEST_DATABASE_URL,"Configure TEST_DATABASE_URL exclusivo de test.");
  const {pool}=createDatabase(process.env.TEST_DATABASE_URL);
  t.after(()=>pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment,"test");
  const users=[],hashes=[];
  for(let i=0;i<2;i++){
    const name="Cach_"+randomUUID().replaceAll("-","").slice(0,12);
    const user=(await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test','user') returning id",[name])).rows[0].id;
    users.push(user);
    hashes.push(tokenHash(randomUUID()));
    await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[hashes[i],user]);
  }
  const lobby=await createMatch(pool,users[0],hashes[0],{
    requestId:randomUUID(),game:"cacheta",capacity:2,options:cachetaDefaults,development:false,entryAmount:0,
  });
  assert.equal(lobby.beta,true);
  const sync=async i=>(await getRoomSync(pool,users[i],lobby.code)).room;
  await lobbyAction(pool,users[1],hashes[1],lobby.code,"join",{commandId:randomUUID()});
  for(const user of users)await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),lobby.id,user]);
  await lobbyAction(pool,users[0],hashes[0],lobby.code,"start",{commandId:randomUUID(),expectedVersion:(await sync(0)).version});
  const before=await sync(0);
  const seat=before.state.turn;
  const action={type:"cacheta-draw",step:before.state.step,seat,source:"stock"};
  const input={commandId:randomUUID(),expectedVersion:before.version,action};
  const send=()=>commandMatch(pool,users[seat],hashes[seat],lobby.code,input);
  await assert.rejects(commandMatch(pool,users[1-seat],hashes[1-seat],lobby.code,input),{code:"NOT_YOUR_TURN"});
  assert.deepEqual(await Promise.all([send(),send()]),[{ok:true},{ok:true}]);
  const own=await sync(seat),other=await sync(1-seat);
  assert.equal(own.version,before.version+1);
  assert.equal(own.state.hand.length,10);
  assert.equal(other.state.hand.length,9);
  assert.ok(other.state.hand.every(id=>!own.state.hand.includes(id)));
  assert.deepEqual((await sync(seat)).state.hand,own.state.hand);
  for(const {event} of (await pool.query("select event from game_match_events where match_id=$1",[lobby.id])).rows){
    assert.deepEqual(event.state.hand,[]);
    assert.ok(!("stock" in event.state));
    assert.ok(event.state.players.every(p=>!("hand" in p)));
  }
});
