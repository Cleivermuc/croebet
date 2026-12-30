import test from "node:test";
import assert from "node:assert/strict";
import {
  cachetaGroup, cachetaPair, cachetaDefaults, cachetaActionSchema, cachetaOptionsSchema,
  solveCacheta, validCachetaWin, wildFaces, gameDefinitions, lobbySeatOptions, maxGamePlayers, gameOptionsForPlayers,
} from "../dist/index.js";

const rules={...cachetaDefaults,wild:"none"};
const ok=(cards,patch={})=>!!cachetaGroup(cards,51,{...rules,...patch});

test("Cacheta: baralhos físicos, ás e limites de sequência",()=>{
  for(const ids of [[0,1,2],[10,11,12,0],[52,1,2],[21,22,23,24,25]])assert.ok(ok(ids));
  for(const ids of [[0,1],[12,0,1],[0,1,15],[0,1,53],[0,1,1],[1,2,4]])assert.ok(!ok(ids));
  assert.ok(!ok([0,1,2],{ace:"high"}));
  assert.ok(!ok([11,12,0],{ace:"low"}));
  assert.ok(ok([11,12,0],{ace:"high"}));
});
test("Cacheta: trinca e extensões respeitam o quarto naipe",()=>{
  assert.ok(ok([6,19,32]));
  assert.ok(ok([6,19,32,58,71]));
  assert.ok(!ok([6,19,58]));
  assert.ok(!ok([6,19,32,45]));
  assert.ok(ok([6,19,32,45],{fourthSuit:true}));
  assert.ok(!ok([6,19,32,58,71,84]));
});
test("Cacheta: identidade do curinga, passagem do rei e limite por grupo",()=>{
  assert.deepEqual(wildFaces(38,cachetaDefaults),[26]);
  assert.deepEqual(wildFaces(12,{...rules,wild:"color"}),[0,13]);
  assert.deepEqual(wildFaces(51,rules),[]);
  assert.deepEqual(cachetaGroup([3,5,39],51,cachetaDefaults),[3,39,5]);
  assert.ok(ok([6,19,39],{wild:"suit"}));
  assert.ok(!ok([6,39,91],{wild:"suit"}));
  assert.ok(!ok([39,40,91],{wild:"suit"}));
  assert.ok(ok([39,40,91],{wild:"suit",natural:true}));
});
test("Cacheta: partições alternativas e validação independente da sugestão",()=>{
  const hand=[0,1,2,52,53,54,8,21,34,9];
  const {wins}=solveCacheta(hand,51,rules);
  assert.equal(wins.length,1);
  const win=wins[0];
  assert.equal(win.discard,9);
  assert.ok(validCachetaWin(hand,win,51,rules));
  assert.ok(!validCachetaWin(hand,{...win,discard:0},51,rules));
  assert.ok(!validCachetaWin(hand,{...win,groups:[[0,1,2],[0,1,2],[8,21,34]]},51,rules));
  assert.ok(!validCachetaWin(hand,{...win,groups:win.groups.slice(1)},51,rules));
  assert.ok(!validCachetaWin(hand,win,51,{...rules,finish:"ten"}));
  const ten=[0,1,2,3,52,53,54,8,21,34];
  const both=solveCacheta(ten,51,rules).wins;
  assert.equal(both[0].discard,null);
  assert.ok(both.some(w=>w.discard!==null));
  for(const w of both)assert.ok(validCachetaWin(ten,w,51,rules));
  assert.equal(solveCacheta(ten,51,{...rules,finish:"nine"}).wins.some(w=>w.discard===null),false);
});
test("Cacheta: contrato do lobby e rejeição de comandos internos do cliente",()=>{
  const def=gameDefinitions.cacheta;
  assert.equal(maxGamePlayers(def,rules),5);
  assert.throws(()=>gameOptionsForPlayers(def,rules,6));
  assert.equal(def.croins,false);
  assert.deepEqual(lobbySeatOptions("cacheta",{beta:true,development:false}),{localPlayers:false,botDifficulty:false});
  assert.equal(lobbySeatOptions("cacheta",{beta:false,development:false}),undefined);
  for(const field of def.settings){
    for(const value of field.choices?.map(c=>c.value)??[true,false]){
      assert.ok(cachetaOptionsSchema.safeParse({...cachetaDefaults,[field.key]:value}).success);
    }
  }
  assert.ok(!cachetaActionSchema.safeParse({type:"cacheta-advance"}).success);
  assert.ok(!cachetaActionSchema.safeParse({type:"cacheta-draw",step:1,seat:0,source:"stock",card:12}).success);
});
test("Cacheta: pares potenciais entre cartas soltas",()=>{
  // 2♠ (14), 3♠ (15), 3♦ (28): o par guloso é [2♠, 3♠], mas 3♦ também forma par potencial com 3♠.
  assert.ok(cachetaPair(14,15,rules));
  assert.ok(cachetaPair(15,28,rules));
  assert.ok(!cachetaPair(14,28,rules));
  assert.ok(!cachetaPair(15,67,rules));
  const {pairs,loose}=solveCacheta([14,15,28],51,rules);
  assert.deepEqual(pairs,[[15,28]]);
  assert.deepEqual(loose,[14]);
  const ungrouped=[...pairs.flat(),...loose];
  assert.ok(ungrouped.every(id=>ungrouped.some(other=>other!==id && cachetaPair(id,other,rules))));
  // 2♠ (14), 3♠ (15), 3♦ (28), 2♣ (1): emparelhamento máximo forma [2♠, 2♣] e [3♠, 3♦] sem deixar soltas.
  const opt=solveCacheta([14,15,28,1],51,rules);
  assert.deepEqual(opt.pairs,[[14,1],[15,28]]);
  assert.deepEqual(opt.loose,[]);
});
