import { cachetaActionSchema, cachetaViewSchema, type GameEngineAction, type GameView } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import { applyCacheta, createCacheta, legalCacheta, parseCacheta, projectCacheta } from "./engine.ts";

const botDrawDelayMs=1100;
const botDropDelayMs=900;
const deadlineCheckMs=500;

export const cachetaDriver: MatchDriver<GameView,GameEngineAction>={
  rulesVersion:1, snapshotOnly:true,
  create:input=>createCacheta(input), parse:parseCacheta,
  project:state=>projectCacheta(parseCacheta(state),null),
  projectFor:(state,seat)=>projectCacheta(parseCacheta(state),seat),
  apply:(state,action)=>applyCacheta(parseCacheta(state),action.type==="cacheta-advance"?action:cachetaActionSchema.parse(action)),
  concurrentActions:a=>a.type==="cacheta-claim" || a.type==="cacheta-announce",
  authorize:(state,seat,action)=>{
    const a=cachetaActionSchema.safeParse(action);
    return a.success && a.data.seat===seat && legalCacheta(parseCacheta(state),a.data);
  },
  // Absolute deadlines survive reconnection, announcements and concurrent claims.
  deferredAutomaticMs:{
    minimumMs:deadlineCheckMs,
    forState:state=>{
      const s=parseCacheta(state);
      if(s.phase==="draw")return botDrawDelayMs;
      if(s.phase==="drop")return botDropDelayMs;
      return deadlineCheckMs;
    },
  },
  automatic:state=>{
    const s=parseCacheta(state);
    if(s.phase==="over")return null;
    const bots=s.players.every(p=>p.kind==="normal" || !p.lives);
    const botTurn=(s.phase==="draw" || s.phase==="drop") && s.players[s.turn].kind==="normal";
    return bots || botTurn || Date.now()>=s.deadline?{type:"cacheta-advance"}:null;
  },
  finished:state=>parseCacheta(state).phase==="over",
  decision:state=>{
    const s=parseCacheta(state);
    return (s.phase==="draw" || s.phase==="drop") && s.players[s.turn].kind==="human"
      ?{seat:s.turn,key:String(s.step)}:null;
  },
  human:(state,seat)=>parseCacheta(state).players[seat]?.kind==="human",
  replace:(state,seat)=>{
    const s=parseCacheta(state);
    if(!s.players[seat])throw Error("ILLEGAL_ACTION");
    s.players[seat].kind="normal";
    return s;
  },
  eventAction:()=>({type:"step"}),
  outcome:state=>{
    const s=parseCacheta(state);
    return {winners:s.winners,humanSeats:s.players.flatMap((p,i)=>p.kind==="human"?[i]:[])};
  },
  summarize:view=>{
    const s=cachetaViewSchema.parse(view);
    return s.players.map((p,i)=>({name:p.name,score:p.lives,bot:p.kind!=="human",winner:s.winners.includes(i)}));
  },
};
