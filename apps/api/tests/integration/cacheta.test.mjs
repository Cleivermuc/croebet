import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cachetaDefaults } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { grantInitialBalance } from "../../dist/modules/economy/service.js";
import { readWallet } from "../../dist/modules/wallet/service.js";
import { readRanking } from "../../dist/modules/rankings/service.js";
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
  assert.equal(lobby.beta,undefined);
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

test("PostgreSQL Cacheta: partida paga movimenta Croins, liquida o pote e entra no ranking de vitórias",async t=>{
  assert.ok(process.env.TEST_DATABASE_URL,"Configure TEST_DATABASE_URL exclusivo de test.");
  const {pool}=createDatabase(process.env.TEST_DATABASE_URL);
  t.after(async()=>{await pool.query("update games set enabled=false where module_id='cacheta'");await pool.end();});
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment,"test");
  await pool.query("update games set enabled=true where module_id='cacheta'");
  const accounts=[];
  for(let i=0;i<2;i++){
    const client=await pool.connect(),name="CachPaid_"+randomUUID().replaceAll("-","").slice(0,12);
    try{
      await client.query("begin");
      const user=(await client.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test','user') returning id",[name])).rows[0].id;
      await grantInitialBalance(client,user);
      const hash=tokenHash(randomUUID());
      await client.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[hash,user]);
      await client.query("commit");
      accounts.push([user,hash]);
    }finally{client.release();}
  }
  const options={...cachetaDefaults,wild:"none"};
  const lobby=await createMatch(pool,...accounts[0],{
    requestId:randomUUID(),game:"cacheta",capacity:2,options,development:false,entryAmount:5,
  });
  assert.equal(lobby.beta,undefined);
  assert.equal(lobby.entryAmount,5);
  await lobbyAction(pool,...accounts[1],lobby.code,"join",{commandId:randomUUID()});
  for(const [user] of accounts)await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),lobby.id,user]);
  const sync=async account=>(await getRoomSync(pool,account[0],lobby.code)).room;
  await lobbyAction(pool,...accounts[0],lobby.code,"start",{commandId:randomUUID(),expectedVersion:(await sync(accounts[0])).version});
  assert.deepEqual(await Promise.all(accounts.map(([user])=>readWallet(pool,user))),[{balance:25},{balance:25}]);
  const {rows:[stored]}=await pool.query("select state from game_matches where id=$1",[lobby.id]);
  const state=structuredClone(stored.state);
  state.phase="drop";
  state.turn=0;
  state.deadline=Date.now()+60_000;
  state.players[0].lives=1;
  state.players[0].hand=[0,1,2,3,4,5,6,7,8,9];
  state.players[1].lives=0;
  state.winners=[];
  const win={groups:[[0,1,2,3,4,5,6,7,8]],discard:9};
  await pool.query("update game_matches set state=$2 where id=$1",[lobby.id,JSON.stringify(state)]);
  const before=await sync(accounts[0]);
  await commandMatch(pool,...accounts[0],lobby.code,{
    commandId:randomUUID(),expectedVersion:before.version,action:{type:"cacheta-win",seat:0,step:state.step,win},
  });
  const room=await sync(accounts[0]);
  assert.deepEqual([room.status,room.state.phase,room.state.winners,room.settlement],["finished","over",[0],"paid"]);
  assert.deepEqual(await Promise.all(accounts.map(([user])=>readWallet(pool,user))),[{balance:35},{balance:25}]);
  const archive=(await pool.query("select beta,valid_for_stats from game_match_archives where id=$1",[lobby.id])).rows[0];
  assert.deepEqual(archive,{beta:false,valid_for_stats:true});
  const ranking=await readRanking(pool,{category:"wins",period:"all",page:1,limit:100,game:"cacheta"},accounts[0][0]);
  assert.equal(ranking.own?.value,1);
  assert.equal(ranking.own?.games,1);
  const loser=await readRanking(pool,{category:"wins",period:"all",page:1,limit:100,game:"cacheta"},accounts[1][0]);
  assert.equal(loser.own,null);
});
