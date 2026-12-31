import { z } from "zod";

export const cachetaOptionsSchema = z.strictObject({
  mode: z.literal("cacheta"), lives: z.enum(["5","7","10"]),
  wild: z.enum(["suit","color","none"]), natural: z.boolean(),
  ace: z.enum(["both","low","high"]), fourthSuit: z.boolean(),
  first: z.enum(["right","left"]), direction: z.enum(["cw","ccw"]),
  takeVira: z.boolean(), takeDiscard: z.boolean(), recycle: z.boolean(),
  announce: z.enum(["free","honest","off"]), reset: z.enum(["draw","discard","round"]),
  claim: z.enum(["off","announced","all"]), seconds: z.enum(["2","4","6"]),
  priority: z.enum(["ten","seat","tie"]), timer: z.enum(["30","60","90"]),
  finish: z.enum(["both","nine","ten"]), ponta: z.boolean(),
});
export type CachetaOptions = z.infer<typeof cachetaOptionsSchema>;
export const cachetaDefaults: CachetaOptions = {
  mode:"cacheta", lives:"7", wild:"suit", natural:false, ace:"both", fourthSuit:false,
  first:"right", direction:"cw", takeVira:false, takeDiscard:true, recycle:true,
  announce:"free", reset:"draw", claim:"off", seconds:"4", priority:"ten", timer:"60",
  finish:"both", ponta:true,
};

const card=z.number().int().min(0).max(103);
const seat=z.number().int().min(0).max(4);
const base={seat, step:z.number().int().nonnegative()};
export const cachetaWinSchema=z.strictObject({
  groups:z.array(z.array(card).min(3).max(10)).min(1).max(3), discard:card.nullable(),
});
export type CachetaWin=z.infer<typeof cachetaWinSchema>;
export const cachetaActionSchema=z.discriminatedUnion("type",[
  z.strictObject({...base,type:z.literal("cacheta-draw"),source:z.enum(["stock","discard","vira"])}),
  z.strictObject({...base,type:z.literal("cacheta-drop"),card}),
  z.strictObject({...base,type:z.literal("cacheta-win"),win:cachetaWinSchema}),
  z.strictObject({...base,type:z.literal("cacheta-announce")}),
  z.strictObject({...base,type:z.literal("cacheta-withdraw")}),
  z.strictObject({...base,type:z.literal("cacheta-claim")}),
]);
export type CachetaAction=z.infer<typeof cachetaActionSchema>;
export const cachetaPlayerSchema=z.object({
  name:z.string(), kind:z.enum(["normal","human"]), lives:z.number().int().nonnegative(),
  ready:z.boolean(), burned:z.boolean(),
});
export const cachetaBoardSchema=z.object({
  game:z.literal("cacheta"), options:cachetaOptionsSchema, round:z.number(), dealer:seat,
  turn:seat, step:base.step, phase:z.enum(["draw","drop","claim","summary","over"]),
  deadline:z.number(), vira:card, tookVira:z.boolean(), firstDraw:z.boolean(),
  winners:z.array(seat), log:z.array(z.string()), move:z.enum(["draw","drop","deal","win","other"]),
  result:z.object({before:z.array(z.number()), winner:seat.nullable(), win:cachetaWinSchema.nullable(),
    reason:z.enum(["win","empty","tie"])}).nullable(),
});
export const cachetaViewSchema=cachetaBoardSchema.extend({
  players:z.array(cachetaPlayerSchema.extend({count:z.number()})),
  stockCount:z.number(), top:card.nullable(), hand:z.array(card), canClaim:z.boolean(), canAnnounce:z.boolean(),
});
export type CachetaView=z.infer<typeof cachetaViewSchema>;

// Two physical copies of each face. Suits of the same color are adjacent.
export const cachetaSuits=["♣","♠","♦","♥"];
export const cachetaRanks=["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
export const rankOf=(id:number)=>id%13;
export const suitOf=(id:number)=>Math.floor(id/13)%4;
export const cachetaLabel=(id:number)=>cachetaRanks[rankOf(id)]+cachetaSuits[suitOf(id)];
export function wildFaces(vira:number,rules:CachetaOptions){
  if(rules.wild==="none")return [];
  const suit=suitOf(vira), next=(rankOf(vira)+1)%13;
  return rules.wild==="color"?[13*suit+next,13*(suit^1)+next]:[13*suit+next];
}

// For each possible single substitution, check the remaining natural cards.
// Return the ordered group so that a joker sits in the gap it fills.
export function cachetaGroup(ids:number[], vira:number, rules:CachetaOptions):number[]|null{
  if(ids.length<3 || ids.length>10 || new Set(ids).size!==ids.length)return null;
  const faces=wildFaces(vira,rules);
  const wilds=ids.filter(id=>faces.includes(id%52));
  if(!rules.natural && wilds.length>1)return null;
  for(const joker of (!wilds.length || rules.natural ? [null,...wilds] : wilds)){
    const fixed=ids.filter(id=>id!==joker);
    if(ids.length<=5 && fixed.every(id=>rankOf(id)===rankOf(fixed[0]))){
      const suits=new Set(fixed.map(suitOf)).size, total=suits+Number(joker!==null);
      if(suits===fixed.length && total>=3 && total<=4 && (rules.fourthSuit || total<=3))
        return [...fixed,...(joker===null?[]:[joker])];
    }
    if(!fixed.every(id=>suitOf(id)===suitOf(fixed[0])))continue;
    const byRank=new Map(fixed.map(id=>[rankOf(id),id]));
    if(byRank.size!==fixed.length)continue;
    const last=rules.ace==="low"?12:13;
    for(let start=rules.ace==="high"?1:0;start+ids.length-1<=last;start++){
      const run:number[]=[];
      let spare=joker;
      for(let k=start;k<start+ids.length;k++){
        const id=byRank.get(k%13);
        if(id!==undefined)run.push(id);
        else if(spare!==null){run.push(spare);spare=null;}
        else break;
      }
      if(run.length===ids.length && spare===null)return run;
    }
  }
  return null;
}

function allowed(groups:number[][], ten:boolean, rules:CachetaOptions){
  return ten ? rules.finish!=="nine" && (!rules.ponta || groups.some(g=>g.length>=4)) : rules.finish!=="ten";
}
export function validCachetaWin(hand:number[],win:CachetaWin,vira:number,rules:CachetaOptions){
  const used=win.groups.flat().concat(win.discard===null?[]:[win.discard]);
  return hand.length===10 && used.length===10 && new Set(used).size===10 && used.every(id=>hand.includes(id))
    && allowed(win.groups,win.discard===null,rules) && win.groups.every(group=>cachetaGroup(group,vira,rules)!==null);
}

export function cachetaPair(a:number,b:number,rules:CachetaOptions){
  if(a%52===b%52)return false;
  const d=Math.abs(rankOf(a)-rankOf(b));
  if(!d)return true;
  if(suitOf(a)!==suitOf(b))return false;
  if(rankOf(a) && rankOf(b))return d<=2;
  return (rules.ace!=="high" && d<=2) || (rules.ace!=="low" && d>=11);
}

// Enumerate only subsets sharing a suit or rank, then combine disjoint masks.
// A mask represents physical positions, never just printed ranks.
export function solveCacheta(hand:number[],vira:number,rules:CachetaOptions){
  if(hand.length>10 || new Set(hand).size!==hand.length)throw Error("INVALID_HAND");
  const faces=wildFaces(vira,rules);
  const groups=new Map<number,number[]>();
  for(const facet of [rankOf,suitOf]){
    for(const key of new Set(hand.map(facet))){
      const pool=hand.map((id,i)=>facet(id)===key || faces.includes(id%52)?1<<i:0).reduce((a,b)=>a|b,0);
      for(let m=pool;m;m=(m-1)&pool){
        const withoutFirst=m&(m-1);
        if(!(withoutFirst&(withoutFirst-1)) || groups.has(m))continue;
        const group=cachetaGroup(hand.filter((_,i)=>m&(1<<i)),vira,rules);
        if(group)groups.set(m,group);
      }
    }
  }
  const positions=new Map(hand.map((id,i)=>[id,i]));
  const spread=(layout:number[][])=>layout.reduce((total,group)=>{
    const slots=group.map(id=>positions.get(id)!);
    return total+Math.max(...slots)-Math.min(...slots)-(slots.length-1);
  },0);
  const layouts=new Map<number,number[][]>([[0,[]]]);
  for(const [mask,group] of groups){
    for(const [used,layout] of layouts){
      if(used&mask)continue;
      const next=[...layout,group], key=used|mask, current=layouts.get(key);
      if(!current || spread(next)<spread(current))layouts.set(key,next);
    }
  }
  const free=(mask:number)=>hand.filter((_,i)=>!(mask&(1<<i)));
  const wins:CachetaWin[]=[];
  let best=0, coverage=0, bestSpread=0;
  for(const [mask,layout] of layouts){
    const count=layout.reduce((sum,g)=>sum+g.length,0), distance=spread(layout);
    if(count>coverage || (count===coverage && distance<bestSpread)){coverage=count;best=mask;bestSpread=distance;}
    if(hand.length===10 && count>=9 && allowed(layout,count===10,rules)){
      wins.push({groups:layout,discard:free(mask)[0]??null});
    }
  }
  wins.sort((a,b)=>Number(a.discard!==null)-Number(b.discard!==null) || spread(a.groups)-spread(b.groups));
  const ungrouped=free(best), n=ungrouped.length;
  const full=(1<<n)-1;
  const bestCount=new Int16Array(full+1);
  const pick=new Int8Array(full+1).fill(-1);
  for(let mask=1;mask<=full;mask++){
    const i=31-Math.clz32(mask&-mask);
    const rest=mask^(1<<i);
    bestCount[mask]=bestCount[rest];
    for(let j=i+1;j<n;j++){
      if(!(rest&(1<<j)) || !cachetaPair(ungrouped[i],ungrouped[j],rules))continue;
      const count=1+bestCount[rest^(1<<j)];
      if(count>bestCount[mask]){bestCount[mask]=count;pick[mask]=j;}
    }
  }
  const pairs:number[][]=[], loose:number[]=[];
  for(let mask=full;mask;){
    const i=31-Math.clz32(mask&-mask);
    const j=pick[mask];
    if(j>=0){pairs.push([ungrouped[i],ungrouped[j]]);mask^=(1<<i)|(1<<j);}
    else{loose.push(ungrouped[i]);mask^=1<<i;}
  }
  return {groups:layouts.get(best)!,pairs,loose,coverage,wins};
}
