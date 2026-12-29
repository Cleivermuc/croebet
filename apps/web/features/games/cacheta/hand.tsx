"use client";

import {useLayoutEffect,useRef,useState} from "react";
import {Check,WandSparkles} from "lucide-react";
import {cachetaLabel,rankOf,suitOf,wildFaces,type CachetaView,type solveCacheta} from "@croebet/shared";
import {Button} from "@/components/ui/button";
import {Face} from "./card";

export type Insertion={step:number;index:number};
type Props={
  state:CachetaView; plan:ReturnType<typeof solveCacheta>;
  selected:number|null; choose:(id:number|null)=>void;
  insert:Insertion|null; sortCue:()=>void;
};

export function Hand({state,plan,selected,choose,insert,sortCue}:Props){
  const [order,setOrder]=useState(state.hand);
  const row=useRef<HTMLDivElement>(null);
  const positions=useRef(new Map<number,{x:number;y:number}>());
  const wilds=wildFaces(state.vira,state.options);
  const cards=order.filter(id=>state.hand.includes(id));
  const added=state.hand.filter(id=>!order.includes(id));
  if(added.length || cards.length!==order.length){
    cards.splice(insert?.step===state.step?insert.index:cards.length,0,...added);
    setOrder(cards);
  }
  const layout=cards.join(",");
  // The slot stays in the flow while its face eases into the new position.
  useLayoutEffect(()=>{
    const host=row.current;
    if(!host)return;
    const next=new Map<number,{x:number;y:number}>();
    const motion=!document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const running:Animation[]=[];
    for(const slot of host.querySelectorAll<HTMLElement>("[data-slot-card]")){
      const id=Number(slot.dataset.slotCard),rect=slot.getBoundingClientRect();
      next.set(id,{x:rect.left,y:rect.top});
      const old=positions.current.get(id),face=slot.querySelector("button");
      if(!old || !face || !motion)continue;
      const x=old.x-rect.left,y=old.y-rect.top;
      if(Math.abs(x)+Math.abs(y)<1)continue;
      running.push(face.animate([
        {transform:`translate(${x}px,${y}px)`},
        {transform:`translate(${x*.32}px,${y*.32-6}px) rotate(${Math.sign(x)*2.5}deg)`,offset:.49},
        {transform:"none"},
      ],{duration:245,easing:"cubic-bezier(.2,.75,.32,1)"}));
    }
    positions.current=next;
    return ()=>running.forEach(anim=>anim.cancel());
  },[layout]);

  function arrange(next:number[]){
    if(next.some((id,i)=>cards[i]!==id)){setOrder(next);sortCue();}
  }
  function move(id:number,to:number){
    const next=cards.filter(c=>c!==id);
    next.splice(Math.max(to,0),0,id);
    arrange(next);
  }
  useLayoutEffect(()=>{
    const host=row.current;
    if(!host)return;
    const reorder=(event:Event)=>{
      const {id,index,origin}=(event as CustomEvent<{id:number;index:number;origin:DOMRect}>).detail;
      if(!cards.includes(id))return;
      positions.current.set(id,{x:origin.x,y:origin.y});
      move(id,index);
    };
    host.addEventListener("cacheta-sort",reorder);
    return ()=>host.removeEventListener("cacheta-sort",reorder);
  });

  return <div className="@container w-full min-w-0 select-none">
    <div className="mb-4 flex flex-wrap items-center justify-center gap-1 text-xs">
      <Button size="sm" variant="secondary" className="gap-1 px-2" onClick={()=>arrange([...plan.groups.flat(),...plan.pairs.flat(),...plan.loose])}>
        <WandSparkles className="size-3.5"/>Organizar
      </Button>
      <Button size="sm" variant="flat" className="px-2" onClick={()=>arrange([...cards].sort((a,b)=>suitOf(a)-suitOf(b)||rankOf(a)-rankOf(b)))}>Naipe</Button>
      <Button size="sm" variant="flat" className="px-2" onClick={()=>arrange([...cards].sort((a,b)=>rankOf(a)-rankOf(b)||suitOf(a)-suitOf(b)))}>Valor</Button>
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-muted" title="Cartas em jogos completos"><Check className="size-3.5 text-flip-green"/>{plan.coverage} de {cards.length}</span>
    </div>
    <div ref={row} role="group" aria-label="Sua mão. Arraste para organizar ou use Alt e as setas." className="ct-row">
      {cards.map((id,i)=>{
        const group=plan.groups.findIndex(g=>g.includes(id)), pair=plan.pairs.some(g=>g.includes(id));
        const wild=wilds.includes(id%52), active=selected===id;
        const label=cachetaLabel(id)+(wild?", curinga":"")+(group>=0?", jogo "+(group+1):pair?", par possível":"");
        return <div key={id} data-slot-card={id} className="ct-slot">
          <Button variant="flat" type="button" aria-label={label} title={label} aria-pressed={active} data-cacheta-card={id} className="ct-card"
            onKeyDown={event=>{
              if(!event.altKey || !["ArrowLeft","ArrowRight"].includes(event.key))return;
              event.preventDefault();move(id,i+(event.key==="ArrowLeft"?-1:1));
            }}
            onClick={()=>choose(active?null:id)}>
            <Face id={id} wild={wild}/>
          </Button>
          {(group>=0 || pair) && <span className="ct-marker" data-group={group} aria-hidden/>}
        </div>;
      })}
    </div>
  </div>;
}
