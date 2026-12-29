"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, Clock3, Heart, Info, RotateCcw, RotateCw, Star, Trophy } from "lucide-react";
import { cachetaLabel, cachetaViewSchema, solveCacheta, wildFaces, type CachetaAction, type CachetaView, type MatchParticipant } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { tableViewerSeat, type GamePresentation, type GameTableProps } from "../game-module";
import { GameControls } from "../game-controls";
import { CancellationNotice } from "../match-cancellation";
import { GameTableLayout } from "../game-table-layout";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { playerProfile } from "../player-name";
import { CardTable } from "../table-2d/card-table";
import { CardDeck, GameCard, PlayerSeat, type TableHeader } from "../table-2d/components";
import { Face } from "./card";
import { Hand,type Insertion } from "./hand";
import { relativeRect } from "../table-2d/motion";
import { useCachetaMotion } from "./motion";
import { useCachetaDrag } from "./drag";
import "./cacheta.css";

function Clock({deadline}:{deadline:number}){
  const [left,setLeft]=useState<number|null>(null);
  useEffect(()=>{
    const tick=()=>setLeft(Math.max(0,Math.ceil((deadline-Date.now())/1000)));
    tick();
    const timer=setInterval(tick,250);
    return ()=>clearInterval(timer);
  },[deadline]);
  return <span className={cn("inline-flex items-center gap-1 text-xs tabular-nums text-muted",left!==null && left<=5 && "text-flip-red")}><Clock3 className="size-3.5"/>{left??"–"}s</span>;
}

function Rules({state:s}:{state:CachetaView}){
  const r=s.options;
  return <Dialog><DialogTrigger asChild><Button size="icon-sm" variant="flat" aria-label="Regras da mesa"><Info className="size-4"/></Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-auto text-sm leading-relaxed">
      <DialogTitle>Cacheta · Regras da mesa</DialogTitle>
      <p>Você começa com {r.lives} vidas. Compre do monte{r.takeDiscard?" ou do topo do descarte":""} e descarte uma carta. {r.takeVira && "Na primeira compra também vale pegar a vira."} Você tem {r.timer} segundos por ação. Se o tempo acabar, o jogo age por você.</p>
      <p><strong>Sequência</strong> · Três ou mais cartas consecutivas do mesmo naipe. O ás vale {r.ace==="both"?"antes do 2 ou depois do rei":r.ace==="low"?"só antes do 2":"só depois do rei"}. K, A e 2 juntos não valem.</p>
      <p><strong>Trinca</strong> · Três cartas de mesmo valor e naipes diferentes. Pode chegar a cinco cartas {r.fourthSuit?"com qualquer naipe":"repetindo naipes da trinca"}.</p>
      <p>{r.wild==="none"?"Sem curinga.":`A carta seguinte à vira ${r.wild==="suit"?"do mesmo naipe":"da mesma cor"} é curinga. Só uma substituição por jogo. ${r.natural?"Pode também valer como carta natural.":"Cada curinga conta para o limite."}`}</p>
      <p>{r.finish!=="ten" && "Bater com nove descarta a décima carta e tira uma vida dos demais. "}{r.finish!=="nine" && `Bater com dez usa todas as cartas${r.ponta?" com pelo menos um jogo de quatro ou mais":""} e tira duas vidas. `}Vence quem ficar por último.</p>
      {r.announce!=="off" && <p>Declare “Na boa” com nove cartas {r.announce==="free"?"mesmo blefando":"quando faltar uma carta para bater"}. O aviso sai {r.reset==="draw"?"na sua compra":r.reset==="discard"?"no seu descarte":"na rodada seguinte"}.</p>}
      {r.claim!=="off" && (r.claim==="all" || r.announce!=="off") && <p>{r.claim==="all"?"Todos os adversários":"Adversários que já estavam na boa"} têm {r.seconds} segundos para furar a fila e bater com o descarte. Quem errar fica queimado até a rodada seguinte. {r.priority==="seat"?"Vale a ordem dos assentos.":r.priority==="ten"?"Dez vence nove. Em caso de empate, vale a ordem dos assentos.":"Dez vence nove. Empate encerra a rodada sem perdas."}</p>}
      <p className="text-muted">Puxe uma carta do monte ou do lixo até sua mão. Arraste para organizar ou use Alt e as setas. Para descartar, solte no lixo ou lance a carta para cima em direção a ele. Traços indicam jogos completos, pontos sugerem pares e a estrela marca o curinga.</p>
    </DialogContent>
  </Dialog>;
}

type Props={
  state:CachetaView; seat?:number; participants:MatchParticipant[]; busy:boolean;
  play:(a:CachetaAction)=>Promise<void>; replay:boolean; header?:TableHeader;
  motion?:GameTableProps["tableMotion"]; onAnimating?:GameTableProps["onAnimating"];
  notice?:ReactNode; controls?:ReactNode; audio?:GameTableProps["audio"];
};
const shape="aspect-2/3 w-(--table-card-width) rounded-[16%/11%]";
export function CachetaTable({state:s,seat,participants,busy,play,replay,header,notice,controls,audio,motion={},onAnimating}:Props){
  const board=useRef<HTMLElement>(null);
  const [picked,pick]=useState<number|null>(null);
  const selected=picked!==null && s.hand.includes(picked)?picked:null;
  const plan=useMemo(()=>solveCacheta(s.hand,s.vira,s.options),[s.hand,s.vira,s.options]);
  const wilds=wildFaces(s.vira,s.options);
  const current=seat===undefined?null:s.players[seat];
  const playing=!!current?.lives && !!s.hand.length && !s.result && !replay && !controls;
  const draw=playing && seat===s.turn && s.phase==="draw";
  const drop=playing && seat===s.turn && s.phase==="drop";
  const [insert,setInsert]=useState<Insertion|null>(null);
  const releaseRef=useCachetaMotion(board,s,seat,replay,motion,onAnimating);
  const lastStep=useRef(s.step);
  useEffect(()=>{
    if(!replay && s.step===lastStep.current+1){
      if(s.move==="draw")audio?.play("card");
      if(s.move==="drop" || s.move==="win")audio?.play("discard");
    }
    lastStep.current=s.step;
  },[s.step,s.move,replay,audio]);
  const base={seat:seat??0,step:s.step};
  const buy=(source:"stock"|"discard"|"vira",index=s.hand.length)=>()=>{
    setInsert({index,step:s.step+1});
    void play({...base,type:"cacheta-draw",source});
  };
  function captureSelection(card:number){
    const root=board.current,button=root?.querySelector('[data-cacheta-card="'+card+'"]');
    if(root && button)releaseRef.current={step:s.step,rect:relativeRect(button,root.getBoundingClientRect()),angle:0};
  }
  const discard=(card:number)=>void play({...base,type:"cacheta-drop",card});
  useCachetaDrag(board,releaseRef,{
    step:s.step,canDraw:draw && !busy,canDrop:drop && !busy,
    buy:(source,index)=>buy(source,index)(),discard,
  });
  const profile=(i:number)=>playerProfile(participants,i,s.players[i].name);
  const active=(i:number)=>!s.result && s.phase!=="claim" && i===s.turn;
  const lives=(i:number)=>{
    const p=s.players[i],before=s.result?.before[i];
    return <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums">
      <Heart className="size-3.5 fill-current text-brand"/>{before!==undefined && before!==p.lives && <span>{before} → </span>}{p.lives}
    </span>;
  };
  const flag=(i:number)=>{
    const p=s.players[i];
    return !p.lives?"Eliminado":p.burned?"Queimado":p.ready?"Na boa":null;
  };
  const aside=<GamePlayersPanel>
    {s.players.map((p,i)=><GamePlayerRow key={i} seat={i} profile={profile(i)} current={active(i)} inactive={!p.lives} bot={p.kind==="normal"}
      detail={flag(i)??(p.count+" cartas")} summary={lives(i)}/>)}
  </GamePlayersPanel>;
  const opponent=(i:number)=>{
    const p=s.players[i];
    return <PlayerSeat profile={profile(i)} seat={i} current={active(i)} inactive={!p.lives} summary={lives(i)}
      identityClassName="[&_p]:truncate" avatarSize="xs" className="max-w-full max-sm:[&_p]:text-xs">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        {p.kind==="normal" && <Bot aria-label="Bot" className="size-3.5"/>}
        {p.lives>0 && <><div aria-hidden className="flex -space-x-3">
          {[0,1,2].map(k=><span data-ct-bot={k===1?i:undefined} className="relative block h-7 w-5 rounded-[4px] shadow-sm" key={k}><Face/></span>)}
        </div>{p.count}</>}
      </div>
      {flag(i) && <Badge size="sm" variant="secondary">{flag(i)}</Badge>}
    </PlayerSeat>;
  };
  const Direction=s.options.direction==="cw"?RotateCw:RotateCcw;
  const center=<div className="ct-center pointer-events-auto flex flex-col items-center gap-3 max-sm:[--table-card-width:clamp(2rem,10.5cqi,2.75rem)]">
    <div className="flex items-center gap-1.5 text-xs font-medium text-muted"><Direction className="size-3.5"/>Rodada {s.round}<Rules state={s}/></div>
    <div className="ct-piles [&>div]:grid [&>div]:justify-items-center [&>div]:gap-1 [&>div]:text-xs [&>div]:text-muted">
      <div><div data-ct-pile="vira"><GameCard className={cn(shape,s.tookVira && "opacity-60")} disabled={busy} label={"Vira "+cachetaLabel(s.vira)}
        onChoose={draw && s.firstDraw && s.options.takeVira?buy("vira"):undefined}><Face id={s.vira}/></GameCard></div>{s.tookVira?"Usada":"Vira"}</div>
      <div><div data-ct-pile="stock"><CardDeck className={cn(shape,"shadow-[0_3px_var(--color-flip-card-back),0_5px_var(--color-flip-card)]",draw && "ring-2 ring-brand")}
        count={s.stockCount} label={"Comprar do monte, "+s.stockCount+" cartas"} disabled={busy} onChoose={draw?buy("stock"):undefined}><Face/></CardDeck></div>Monte</div>
      <div><div data-ct-pile="discard"><GameCard key={s.top??"empty"} className={cn(shape,"bg-contrast/6",s.top===null?"border border-dashed border-contrast/20":"")}
        disabled={busy} label={s.top===null?"Descarte vazio":"Descarte "+cachetaLabel(s.top)}
        onChoose={draw && s.top!==null && s.options.takeDiscard?buy("discard"):undefined}>{s.top!==null?<Face id={s.top} wild={wilds.includes(s.top%52)}/>:null}</GameCard></div>Lixo</div>
    </div>
    {wilds.length>0 && <span className="flex items-center gap-1.5 rounded-full bg-contrast/6 px-2.5 py-1 text-xs font-medium"><Star className="size-3 fill-flip-yellow text-flip-yellow"/>Curinga {wilds.map(cachetaLabel).join(" · ")}</span>}
  </div>;
  const win10=plan.wins.find(w=>w.discard===null);
  const win9=plan.wins.find(w=>w.discard!==null && selected===w.discard) ?? plan.wins.find(w=>w.discard!==null);
  const result=s.result;
  const title=result?(result.winner!==null?s.players[result.winner].name+" bateu com "+(result.win?.discard===null?10:9):result.reason==="tie"?"Empate sem perda":"Monte esgotado"):
    s.phase==="claim"?"Disputa pelo descarte":draw?"Sua vez de comprar":drop?(selected===null?"Escolha uma carta":cachetaLabel(selected)+" selecionado"): "Vez de "+s.players[s.turn].name;
  const status=<span className="inline-flex flex-wrap items-center justify-center gap-2">
    {result?.win && <Trophy className="size-4 text-flip-yellow"/>}{title}
    {!replay && !controls && s.deadline>0 && <Clock deadline={s.deadline}/>}
  </span>;
  const hand=seat!==undefined && playing && <section className="pointer-events-auto w-full min-w-0" aria-label="Cartas da sua vaga">
    <div className="mb-1 flex items-center justify-center gap-2 text-xs font-medium">
      {profile(seat).name}{lives(seat)}{flag(seat) && <Badge size="sm">{flag(seat)}</Badge>}
    </div>
    <Hand state={s} selected={selected} choose={pick} plan={plan} insert={insert} sortCue={()=>audio?.play("card")}/>
  </section>;
  const actions=<div className="flex flex-wrap items-center justify-center gap-2">
    {result?.win?.groups.map((g,i)=><span className="rounded-lg bg-contrast/6 px-2 py-1 text-sm" key={i}>{g.map(cachetaLabel).join(" ")}</span>)}
    {draw && <>
      <Button size="sm" disabled={busy} onClick={buy("stock")}>Monte</Button>
      {s.top!==null && s.options.takeDiscard && <Button size="sm" variant="secondary" disabled={busy} onClick={buy("discard")}>Lixo</Button>}
      {s.firstDraw && s.options.takeVira && <Button size="sm" variant="secondary" disabled={busy} onClick={buy("vira")}>Vira</Button>}
    </>}
    {drop && <>
      <Button size="sm" disabled={busy || selected===null} onClick={()=>{if(selected!==null){captureSelection(selected);discard(selected);}}}>Descartar</Button>
      {win9 && <Button size="sm" disabled={busy} onClick={()=>{captureSelection(win9.discard!);void play({...base,type:"cacheta-win",win:win9});}}>Bater 9 · sai {cachetaLabel(win9.discard!)}</Button>}
      {win10 && <Button size="sm" disabled={busy} onClick={()=>play({...base,type:"cacheta-win",win:win10})}>Bater 10</Button>}
    </>}
    {playing && s.canAnnounce && <Button size="sm" variant="secondary" disabled={busy} onClick={()=>play({...base,type:"cacheta-announce"})}>Na boa</Button>}
    {playing && current?.ready && s.phase!=="claim" && <Button size="sm" variant="secondary" disabled={busy} onClick={()=>play({...base,type:"cacheta-withdraw"})}>Retirar aviso</Button>}
    {playing && s.canClaim && <Button size="sm" disabled={busy} title="Se não bater, você fica queimado nesta rodada." onClick={()=>play({...base,type:"cacheta-claim"})}>Furar fila</Button>}
  </div>;
  const table=<CardTable board={board} header={header} isReplay={replay} data-testid="cacheta-table" data-ct-live={playing || undefined} aria-label="Mesa de Cacheta"
    hand={hand} actionBar={{wide:replay,inlineStatus:true,status,children:controls??actions}}
    table={{count:s.players.length,localSeat:playing?seat:undefined,center,centerSpace:<span className="h-48"/>,seat:opponent,
      surfaceClassName:playing?"max-sm:bottom-40 max-sm:top-16 @[47rem]/table-oval:top-[8%] @[47rem]/table-oval:bottom-24":undefined}}/>;
  return header?<GameTableLayout aside={aside} history={s.log.map(message=>({message}))}>{notice}{table}</GameTableLayout>:table;
}

function Table({room,game,busy,play,viewerId,controls,exit,resultControl,replayControls,audio,tableMotion,onAnimating,replayDelay}:GameTableProps){
  const state=useMemo(()=>cachetaViewSchema.parse(room.state),[room.state]);
  const seat=tableViewerSeat(room,viewerId);
  return <CachetaTable key={room.code+":"+state.round+":"+seat} state={state} seat={seat} busy={busy || room.status!=="playing"}
    play={play} motion={{timeScale:replayDelay?1000/replayDelay:1,...tableMotion}} onAnimating={onAnimating} replay={!!replayControls} participants={room.participants} audio={audio} controls={replayControls??resultControl}
    notice={<CancellationNotice match={room}/>}
    header={{identity:<><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development?<Badge>Dev</Badge>:room.beta?<Badge>Beta</Badge>:null}</>,
      controls:<GameControls audio={audio} developmentControls={controls} exit={exit}/>}}/>;
}
export const presentation:GamePresentation={
  Table,managesLive:false,
  result:room=>{
    const s=cachetaViewSchema.parse(room.state);
    return {round:s.round,scoreLabel:"vidas",scoreIcon:Heart,
      players:s.players.map((p,seat)=>({seat,name:p.name,score:p.lives,roundScore:p.lives-(s.result?.before[seat]??p.lives),winner:s.winners.includes(seat)}))};
  },
};
