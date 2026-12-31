import assert from "node:assert/strict";
import test from "node:test";
import { cachetaDefaults, cachetaViewSchema, solveCacheta } from "@croebet/shared";
import { createCacheta, applyCacheta, projectCacheta, parseCacheta, legalCacheta } from "../dist/modules/games/cacheta/engine.js";
import { cachetaDriver as driver } from "../dist/modules/games/cacheta/driver.js";

const start=(n=3,options={},kind="human")=>createCacheta({
  setup:Array.from({length:n},(_,i)=>({name:"Pessoa "+i,kind})),
  options:{...cachetaDefaults,wild:"none",...options},
});
const action=(s,data)=>({seat:s.turn,step:s.step,...data});
const draw=(s,source="stock")=>applyCacheta(s,action(s,{type:"cacheta-draw",source}));
const drop=(s,card)=>applyCacheta(s,action(s,{type:"cacheta-drop",card}));
const dropAt=(s,card,now)=>applyCacheta(s,action(s,{type:"cacheta-drop",card}),now);
const advance={type:"cacheta-advance"};
function conserved(s){
  const all=[...s.stock,...s.discard,...s.players.flatMap(p=>p.hand),...s.tookVira?[]:[s.vira]];
  assert.equal(all.length,104);
  assert.equal(new Set(all).size,104);
}
test("Cacheta: cada vaga recebe só a própria projeção inclusive na reconexão",()=>{
  let s=start(5);
  conserved(s);
  assert.equal(s.stock.length,58);
  assert.equal(s.turn,(s.dealer+4)%5);
  const actor=s.turn, card=s.stock.at(-1);
  const original=structuredClone(s);
  const a=action(s,{type:"cacheta-draw",source:"stock"});
  assert.ok(!driver.authorize(s,(actor+1)%5,a));
  assert.throws(()=>draw(s,"discard"));assert.throws(()=>draw(s,"vira"));
  const next=draw(s);
  assert.deepEqual(s,original);
  s=parseCacheta(JSON.parse(JSON.stringify(next)));
  assert.ok(!driver.authorize(s,actor,a));
  assert.throws(()=>draw(s));assert.throws(()=>drop(s,s.stock.at(-1)));
  for(const seat of [0,1,2,3,4,null]){
    const v=cachetaViewSchema.parse(projectCacheta(s,seat));
    assert.deepEqual(v.hand,seat===null?[]:s.players[seat].hand);
    assert.equal(v.hand.includes(card),seat===actor);
    for(const key of ["stock","discard","claims"])assert.ok(!(key in v));
    assert.ok(v.players.every(p=>!("hand" in p)));
  }
  assert.deepEqual(driver.projectFor(driver.replace(s,actor),actor).hand,[]);
  s=drop(s,card);
  assert.equal(projectCacheta(s,null).top,card);
  assert.equal(s.turn,(actor+1)%5);
  assert.equal(s.discard.at(-1),card);
  assert.ok(draw(s,"discard").players[s.turn].hand.includes(card));
  conserved(s);
});
test("Cacheta: vira só na abertura, sentido inverso e reciclagem sem mover o topo",()=>{
  const initial=start(4,{first:"left",direction:"ccw",takeVira:true});
  assert.equal(initial.turn,(initial.dealer+1)%4);
  const picked=draw(initial,"vira");
  assert.equal(picked.players[initial.turn].hand.at(-1),initial.vira);
  conserved(picked);
  picked.discard.push(...picked.stock.splice(0));
  const s=drop(picked,initial.vira);
  assert.equal(s.turn,initial.dealer);
  assert.deepEqual(s.discard,[initial.vira]);conserved(s);
  assert.throws(()=>draw(s,"vira"));
  picked.options.recycle=false;
  const tie=drop(picked,initial.vira);
  assert.equal(tie.result.reason,"empty");
  assert.deepEqual(tie.players.map(p=>p.lives),tie.result.before);
});
test("Cacheta: batida informada é revalidada, eliminações e carteador",()=>{
  for(const ten of [false,true]){
    const s=start(3);s.phase="drop";s.turn=0;s.dealer=1;
    const hand=[0,1,2,4,17,30,8,9,10,ten?3:51];
    s.players[0].hand=hand;s.players[1].lives=1;
    const win=solveCacheta(hand,s.vira,s.options).wins[0];
    const a=action(s,{type:"cacheta-win",win});
    assert.throws(()=>applyCacheta(s,{...a,win:{...win,discard:0}}));
    const end=applyCacheta(s,a);
    assert.deepEqual(end.players.map(p=>p.lives),[7,0,ten?5:6]);
    assert.equal(end.phase,"summary");
    assert.throws(()=>drop(end,0));
    const next=applyCacheta(end,advance);
    assert.equal(next.round,2);assert.equal(next.dealer,2);
    assert.deepEqual(next.players[1].hand,[]);conserved(next);
  }
});
function dispute(priority="ten",both=false){
  const s=start(4,{claim:"announced",priority});
  s.phase="drop";s.turn=0;s.players[0].hand=[2,5,6,7,8,9,10,11,12,13];
  s.players[1].hand=[0,1,16,17,18,31,32,33,both?19:41];
  s.players[2].hand=[52,53,68,69,70,71,83,84,85];
  s.players[3].hand=[3,21,23,27,34,42,46,47,50];
  for(const p of s.players.slice(1))p.ready=true;
  return drop(s,2);
}
test("Cacheta: concorrência por um só descarte, prioridade por regra e empate",()=>{
  for(const [priority,both,winner] of [["ten",false,2],["seat",false,1],["ten",true,1],["tie",true,null]]){
    let s=dispute(priority,both);
    assert.equal(s.phase,"claim");
    const deadline=s.deadline;
    for(const seat of [2,1]){
      const a=action(s,{type:"cacheta-claim",seat});
      assert.ok(!legalCacheta(s,a,deadline));
      s=applyCacheta(s,a);
      assert.equal(s.deadline,deadline);
      assert.ok(!legalCacheta(s,a));
      assert.throws(()=>draw(s));
    }
    const end=applyCacheta(s,advance);
    assert.equal(end.result.winner,winner);
    assert.equal(end.players.filter(p=>p.hand.includes(2)).length,winner===null?0:1);
    if(winner===null)assert.deepEqual(end.players.map(p=>p.lives),[7,7,7,7]);
  }
});
test("Cacheta: a janela só espera quando alguém pode vencer com o descarte",()=>{
  const now=1_000_000;
  const noWin=[[0,5,10,15,20,25,30,35,40],[1,6,11,16,21,26,31,36,41]];
  for(const n of [2,3]){
    const s=start(n,{claim:"announced",seconds:"6",timer:"30"});
    s.phase="drop";s.turn=0;
    s.players[0].hand=[44,45,46,60,61,62,75,76,77,90];
    for(const [index,p] of s.players.slice(1).entries()){
      p.hand=[...noWin[index]];
      p.ready=true;
      assert.equal(solveCacheta([...p.hand,90],s.vira,s.options).wins.length,0);
    }
    const next=dropAt(s,90,now);
    assert.equal(next.phase,"draw");
    assert.equal(next.turn,1);
    assert.equal(next.deadline,now+30_000);
  }
});
test("Cacheta: jogador que acabou de jogar não disputa mesmo ficando pifado",()=>{
  const now=1_000_000;
  const s=start(3,{claim:"announced",seconds:"6",timer:"30"},"normal");
  s.phase="drop";s.turn=0;
  s.players[0].hand=[2,3,4,5,16,17,18,32,33,34];
  assert.ok(solveCacheta(s.players[0].hand,s.vira,s.options).wins.some(win=>win.discard===null));
  const opponents=[[52,57,62,67,72,77,82,87,97],[0,6,12,19,25,31,37,43,49]];
  for(const [index,p] of s.players.slice(1).entries()){
    p.hand=opponents[index];
    p.ready=true;
    assert.equal(solveCacheta([...p.hand,5],s.vira,s.options).wins.length,0);
  }
  const next=dropAt(s,5,now);
  assert.equal(next.players[0].ready,true);
  assert.equal(next.phase,"draw");
  assert.equal(next.turn,1);
  assert.equal(next.deadline,now+30_000);
});
test("Cacheta: pifado, queima e timeout não bloqueiam o turno regular",()=>{
  let s=dispute();
  for(const seat of [1,2,3])assert.equal(projectCacheta(s,seat).canClaim,true);
  const deadline=s.deadline;
  s=applyCacheta(s,action(s,{type:"cacheta-claim",seat:3}));
  assert.equal(s.deadline,deadline);
  s=applyCacheta(s,advance);
  assert.equal(s.players[3].burned,true);
  assert.equal(s.players[3].lives,7);
  assert.equal(s.discard.at(-1),2);
  s=draw(s,"discard");assert.equal(s.players[1].ready,false);
  s=start(3,{announce:"honest"});
  s.players[s.turn].hand=[0,1,16,17,18,31,32,33,41];
  const a=action(s,{type:"cacheta-announce"});
  assert.ok(legalCacheta(s,a));
  s=applyCacheta(s,a);
  assert.ok(!legalCacheta(s,a));
  const withdrawn=applyCacheta(s,action(s,{type:"cacheta-withdraw"}));
  assert.equal(withdrawn.players[s.turn].ready,false);
  assert.ok(!legalCacheta(withdrawn,a));
  assert.equal(driver.automatic(s),null);
  s.deadline=Date.now()-1;
  assert.deepEqual(driver.automatic(s),advance);
  assert.equal(driver.apply(s,advance).phase,"drop");
});
for(const n of [2,3,4,5])test(`Cacheta: partida completa com ${n} jogadores e 104 cartas físicas`,()=>{
  let s=start(n,{wild:n===2?"none":n===3?"color":"suit",claim:n===4?"all":"off",lives:"5"},"normal");
  for(let i=0;s.phase!=="over";i++){
    assert.ok(i<12000,"partida deve terminar");
    conserved(s);
    s=applyCacheta(s,advance);
  }
  conserved(s);
  assert.equal(s.winners.length,1);
  assert.equal(s.players.filter(p=>p.lives>0).length,1);
});
