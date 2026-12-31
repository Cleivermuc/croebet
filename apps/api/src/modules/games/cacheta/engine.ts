import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  cachetaBoardSchema, cachetaPlayerSchema, cachetaLabel, cachetaOptionsSchema,
  solveCacheta, validCachetaWin, wildFaces,
  type CachetaAction, type CachetaView, type CachetaWin,
} from "@croebet/shared";
import type { GameSetup } from "../../matches/driver.ts";

const cards=z.array(z.number().int().min(0).max(103));
const schema=cachetaBoardSchema.extend({
  players:z.array(cachetaPlayerSchema.extend({hand:cards.max(10),withdrawn:z.number().int().default(-1)})).min(2).max(5),
  stock:cards, discard:cards, claims:z.array(z.number().int().min(0).max(4)),
});
export type State=z.infer<typeof schema>;
export function parseCacheta(value:unknown){return schema.parse(value);}
type Advance={type:"cacheta-advance"};
function reject():never{throw Error("ILLEGAL_ACTION");}

function shuffle(deck:number[]){
  for(let i=deck.length-1;i>0;i--){
    const j=randomInt(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}
function log(s:State,text:string){
  s.log.unshift(text);
  if(s.log.length>40)s.log.length=40;
}
function order(s:State,from:number,dir=s.options.direction==="cw"?1:-1){
  const n=s.players.length;
  return Array.from({length:n},(_,i)=>(from+dir*(i+1)+n)%n).filter(i=>s.players[i].lives>0);
}
function phase(s:State,next:State["phase"],now:number){
  s.step++;
  s.phase=next;
  s.deadline=next==="over"?0:now+(next==="summary"?6500:1000*Number(next==="claim"?s.options.seconds:s.options.timer));
}
function deal(s:State,now:number){
  s.round++;
  s.result=null;
  s.move="deal";
  s.stock=shuffle(Array.from({length:104},(_,id)=>id));
  s.discard=[];s.claims=[];s.tookVira=false;s.firstDraw=true;
  for(const p of s.players){p.hand=[];p.burned=false;p.ready=false;}
  const seats=order(s,s.dealer,s.options.first==="right"?-1:1);
  for(let i=0;i<9;i++)for(const seat of seats)s.players[seat].hand.push(s.stock.pop()!);
  s.vira=s.stock.pop()!;
  s.turn=seats[0];
  phase(s,"draw",now);
  log(s,`Rodada ${s.round} · Vira ${cachetaLabel(s.vira)} · ${s.players[s.turn].name} começa.`);
  return s;
}
export function createCacheta(input:GameSetup,now=Date.now()):State{
  const options=cachetaOptionsSchema.parse(input.options);
  if(input.setup.length<2 || input.setup.length>5)reject();
  const players=input.setup.map(p=>({...p,hand:[],withdrawn:-1,lives:Number(options.lives),ready:false,burned:false}));
  return deal({game:"cacheta",options,players,round:0,turn:0,step:0,phase:"draw",deadline:0,
    dealer:randomInt(players.length),vira:0,tookVira:false,firstDraw:true,stock:[],discard:[],
    winners:[],log:[],move:"deal",result:null,claims:[]},now);
}

function finish(s:State,now:number,reason:"win"|"empty"|"tie",winner:number|null=null,win:CachetaWin|null=null){
  s.result={before:s.players.map(p=>p.lives),winner,win,reason};
  s.claims=[];
  if(winner!==null && win){
    const p=s.players[winner];
    const loss=win.discard===null?2:1;
    if(win.discard!==null){
      p.hand=p.hand.filter(id=>id!==win.discard);
      s.discard.push(win.discard);
    }
    s.move="win";
    s.turn=winner;
    log(s,`${p.name} bateu com ${loss===2?10:9} · ${win.groups.map(group=>group.map(cachetaLabel).join(" ")).join(" / ")}`);
    for(const [i,other] of s.players.entries()){
      if(i===winner || !other.lives)continue;
      other.lives=Math.max(0,other.lives-loss);
      if(!other.lives)log(s,other.name+" saiu da disputa.");
    }
  }else log(s,(reason==="tie"?"Batidas empatadas":"Monte esgotado")+" · Ninguém perde vidas.");
  const alive=order(s,s.turn);
  if(alive.length===1)s.winners=alive;
  phase(s,s.winners.length?"over":"summary",now);
}
function nextTurn(s:State,now:number){
  if(!s.stock.length){
    if(!s.options.recycle || s.discard.length<2)return finish(s,now,"empty");
    s.stock=shuffle(s.discard.splice(0,s.discard.length-1));
    log(s,"Descarte reembaralhado. O topo continua disponível.");
  }
  s.turn=order(s,s.turn)[0];
  phase(s,"draw",now);
}

function canAnnounce(s:State,seat:number){
  const p=s.players[seat];
  if(!p?.lives || p.ready || p.withdrawn===s.step || p.hand.length!==9 || s.options.announce==="off" ||
    (s.phase!=="draw" && s.phase!=="drop"))return false;
  if(s.options.announce==="free")return true;
  // Use only the player's hand and open indicator, never peek into the stock.
  for(let face=0;face<52;face++){
    const candidate=[face,face+52].find(id=>!p.hand.includes(id) && (s.tookVira || id!==s.vira));
    if(candidate!==undefined && solveCacheta([...p.hand,candidate],s.vira,s.options).wins.length)return true;
  }
  return false;
}
function eligible(s:State,seat:number){
  const p=s.players[seat];
  return !!p?.lives && seat!==s.turn && !p.burned && !s.claims.includes(seat)
    && (s.options.claim==="all" || (s.options.claim==="announced" && p.ready));
}
function claimWin(s:State,seat:number){
  const hand=[...s.players[seat].hand,s.discard.at(-1)!];
  return solveCacheta(hand,s.vira,s.options).wins.find(win=>win.discard!==s.discard.at(-1));
}
function canWinClaim(s:State,seat:number){
  return eligible(s,seat) && !!claimWin(s,seat);
}
function resolve(s:State,now:number){
  // Seat order is stable regardless of packet arrival order. Transfer exactly once.
  const attempts=order(s,s.turn).filter(i=>s.claims.includes(i));
  const valid:{seat:number;win:CachetaWin}[]=[];
  for(const seat of attempts){
    const win=claimWin(s,seat);
    if(win)valid.push({seat,win});
    else{
      s.players[seat].burned=true;
      log(s,s.players[seat].name+" queimou e só poderá furar na próxima rodada.");
    }
  }
  s.claims=[];
  if(!valid.length)return nextTurn(s,now);
  if(s.options.priority!=="seat")valid.sort((a,b)=>Number(a.win.discard!==null)-Number(b.win.discard!==null));
  const {seat,win}=valid[0];
  if(s.options.priority==="tie" && valid.length>1 && (win.discard===null)===(valid[1].win.discard===null))return finish(s,now,"tie");
  s.players[seat].hand.push(s.discard.pop()!);
  log(s,s.players[seat].name+" furou a fila.");
  finish(s,now,"win",seat,win);
}

export function legalCacheta(s:State,a:CachetaAction,now=Date.now()){
  const p=s.players[a.seat];
  if(!p?.lives || s.step!==a.step || now>=s.deadline)return false;
  if(a.type==="cacheta-announce")return canAnnounce(s,a.seat);
  if(a.type==="cacheta-withdraw")return p.ready && (s.phase==="draw" || s.phase==="drop");
  if(a.type==="cacheta-claim")return s.phase==="claim" && eligible(s,a.seat);
  if(s.turn!==a.seat)return false;
  if(a.type==="cacheta-draw")return s.phase==="draw" && p.hand.length===9 && (
    a.source==="stock"?s.stock.length>0:a.source==="discard"?s.discard.length>0 && s.options.takeDiscard:
    s.firstDraw && s.options.takeVira && !s.tookVira);
  if(s.phase!=="drop" || p.hand.length!==10)return false;
  return a.type==="cacheta-drop"?p.hand.includes(a.card):validCachetaWin(p.hand,a.win,s.vira,s.options);
}

function play(s:State,a:CachetaAction,now:number){
  const p=s.players[a.seat];
  switch(a.type){
    case "cacheta-announce":
      p.ready=true;log(s,p.name+" está pifado.");break;
    case "cacheta-withdraw":
      p.ready=false;p.withdrawn=s.step;log(s,p.name+" retirou o aviso de pifado.");break;
    case "cacheta-claim":
      s.claims.push(a.seat);break;
    case "cacheta-draw":{
      const id=a.source==="stock"?s.stock.pop()!:a.source==="discard"?s.discard.pop()!:s.vira;
      if(a.source==="vira")s.tookVira=true;
      s.firstDraw=false;
      p.hand.push(id);
      if(s.options.reset==="draw")p.ready=false;
      s.move="draw";
      log(s,p.name+(a.source==="stock"?" comprou do monte.":a.source==="vira"?" comprou a vira.":" pegou "+cachetaLabel(id)+" do descarte."));
      phase(s,"drop",now);break;
    }
    case "cacheta-win":
      finish(s,now,"win",a.seat,a.win);break;
    case "cacheta-drop":{
      p.hand.splice(p.hand.indexOf(a.card),1);
      s.discard.push(a.card);
      if(s.options.reset==="discard")p.ready=false;
      s.move="drop";
      log(s,p.name+" descartou "+cachetaLabel(a.card)+".");
      if(p.kind==="normal" && solveCacheta(p.hand,s.vira,s.options).coverage>=6 && canAnnounce(s,a.seat)){
        p.ready=true;log(s,p.name+" está pifado.");
      }
      if(s.players.some((_,i)=>canWinClaim(s,i))){
        phase(s,"claim",now);
        for(const [i,other] of s.players.entries()){
          if(other.kind==="normal" && canWinClaim(s,i))s.claims.push(i);
        }
      }else nextTurn(s,now);
      break;
    }
  }
  return s;
}

export function botCacheta(s:State):CachetaAction{
  const seat=s.turn, step=s.step, hand=s.players[seat].hand;
  const solve=(ids:number[])=>solveCacheta(ids,s.vira,s.options);
  if(s.phase==="draw"){
    const top=s.discard.at(-1);
    const source=top!==undefined && s.options.takeDiscard && solve([...hand,top]).coverage>solve(hand).coverage
      ?"discard":s.firstDraw && s.options.takeVira && solve([...hand,s.vira]).wins.length?"vira":"stock";
    return {type:"cacheta-draw",seat,step,source};
  }
  const plan=solve(hand);
  if(plan.wins.length)return {type:"cacheta-win",seat,step,win:plan.wins[0]};
  const loose=plan.loose.length?plan.loose:plan.pairs.length?plan.pairs.flat():hand;
  const wild=wildFaces(s.vira,s.options);
  const pool=loose.filter(id=>!wild.includes(id%52));
  const choices=pool.length?pool:loose;
  return {type:"cacheta-drop",seat,step,card:choices[randomInt(choices.length)]};
}
export function applyCacheta(current:State,a:CachetaAction|Advance,now=Date.now()){
  const s=structuredClone(current);
  if(a.type!=="cacheta-advance"){
    if(!legalCacheta(s,a,now))reject();
    return play(s,a,now);
  }
  if(s.phase==="over")reject();
  if(s.phase==="summary"){
    s.dealer=order(s,s.dealer)[0];
    return deal(s,now);
  }
  if(s.phase==="claim"){resolve(s,now);return s;}
  const p=s.players[s.turn];
  if(p.kind==="human")log(s,"Tempo esgotado para "+p.name+". Ação automática.");
  return play(s,botCacheta(s),now);
}
export function projectCacheta(s:State,seat:number|null):CachetaView{
  const viewer=seat!==null && s.players[seat]?.kind==="human"?seat:null;
  return {
    game:"cacheta",options:s.options,round:s.round,dealer:s.dealer,turn:s.turn,step:s.step,phase:s.phase,
    deadline:s.deadline,vira:s.vira,tookVira:s.tookVira,firstDraw:s.firstDraw,move:s.move,
    winners:s.winners,log:s.log,result:s.result,stockCount:s.stock.length,top:s.discard.at(-1)??null,
    players:s.players.map(p=>({name:p.name,kind:p.kind,lives:p.lives,ready:p.ready,burned:p.burned,count:p.hand.length})),
    hand:viewer===null?[]:s.players[viewer].hand,
    canClaim:viewer!==null && s.phase==="claim" && eligible(s,viewer),
    canAnnounce:viewer!==null && canAnnounce(s,viewer),
  };
}
