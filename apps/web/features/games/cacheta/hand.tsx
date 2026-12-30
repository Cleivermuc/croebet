"use client";

import {useLayoutEffect,useRef} from "react";
import {cachetaLabel,cachetaPair,wildFaces,type CachetaView,type solveCacheta} from "@croebet/shared";
import {Button} from "@/components/ui/button";
import {cn} from "@/lib/utils";
import {Face} from "./card";

export type Insertion={step:number;index:number};
type Props={
  state:CachetaView; cards:number[]; arrange:(next:number[])=>void;
  plan:ReturnType<typeof solveCacheta>;
  selected:number|null; choose:(id:number|null)=>void;
  onDiscard?:(id:number)=>void;
};

export function Hand({state,cards,arrange,plan,selected,choose,onDiscard}:Props){
  const row=useRef<HTMLDivElement>(null);
  const positions=useRef(new Map<number,{x:number;y:number}>());
  const wilds=wildFaces(state.vira,state.options);
  const ungrouped=[...plan.pairs.flat(),...plan.loose];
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

  return <div className="min-w-0 select-none pt-2">
    <div ref={row} role="group" aria-label="Sua mão. Arraste para organizar ou use Alt e as setas." data-ct-row=""
      className="flex items-center justify-center gap-[clamp(3px,0.64cqi,6px)] pb-[11px] @max-[35rem]:grid @max-[35rem]:grid-cols-[repeat(5,min(17.7cqi,9.1dvh))] @max-[35rem]:gap-x-[5px] @max-[35rem]:gap-y-[10px] max-sm:[@media(max-height:745px)]:grid-cols-[repeat(5,min(17.7cqi,8.45dvh))]">
      {cards.map((id,i)=>{
        const group=plan.groups.findIndex(g=>g.includes(id));
        const pair=group<0 && ungrouped.some(other=>other!==id && cachetaPair(id,other,state.options));
        const wild=wilds.includes(id%52), active=selected===id;
        const label=cachetaLabel(id)+(wild?", curinga":"")+(group>=0?", jogo "+(group+1):pair?", par possível":"");
        const markerColor=group===0?"bg-[#51c997]":group===1?"bg-[#60bdef]":group===2?"bg-[#c38df5]":
          "left-[calc(50%-8px)] right-auto w-4 bg-[radial-gradient(circle,#949494_1.4px,transparent_1.6px)] bg-[length:6px_3px] bg-center";
        return <div key={id} data-slot-card={id}
          className="group relative aspect-[2/3] w-[min(8.6cqi,12dvh,5.1rem)] flex-none touch-none rounded-[16%/10.66%] focus-within:z-[3] @max-[35rem]:w-full data-[held]:bg-surface data-[held]:outline-1 data-[held]:outline-dashed data-[held]:outline-[#8888] data-[held]:-outline-offset-1 data-[gap]:after:absolute data-[gap]:after:inset-[10%_auto_10%_-4px] data-[gap]:after:w-[3px] data-[gap]:after:rounded-[5px] data-[gap]:after:bg-brand data-[gap]:after:shadow-[0_0_8px_#ff2c67aa] data-[gap]:after:content-[''] data-[gap=end]:after:left-auto data-[gap=end]:after:right-[-4px]">
          <Button variant="flat" type="button" aria-label={label} title={label} aria-pressed={active} data-cacheta-card={id}
            className="absolute inset-0 block h-full w-full touch-none cursor-grab select-none rounded-[inherit] border-0 bg-transparent p-0 [-webkit-touch-callout:none] [transition:translate_0.17s_cubic-bezier(0.2,0.88,0.28,1.35),box-shadow_0.16s] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-foreground [@media(hover:hover)]:hover:not-aria-pressed:-translate-y-[6%] [@media(hover:hover)]:hover:not-aria-pressed:shadow-[0_7px_15px_#0004] aria-pressed:-translate-y-[12%] aria-pressed:shadow-[0_0_0_2px_var(--color-brand),0_5px_22px_#ff2c6740] aria-pressed:before:absolute aria-pressed:before:left-[43%] aria-pressed:before:-top-2 aria-pressed:before:h-[3px] aria-pressed:before:w-[14%] aria-pressed:before:rounded-[2px] aria-pressed:before:bg-brand aria-pressed:before:content-[''] @max-[35rem]:aria-pressed:-translate-y-[6%] @max-[35rem]:aria-pressed:before:hidden group-data-[held]:opacity-0"
            onKeyDown={event=>{
              if(!event.altKey || !["ArrowLeft","ArrowRight"].includes(event.key))return;
              event.preventDefault();move(id,i+(event.key==="ArrowLeft"?-1:1));
            }}
            onClick={()=>choose(active?null:id)}
            onDoubleClick={()=>onDiscard?.(id)}>
            <Face id={id} wild={wild}/>
          </Button>
          {(group>=0 || pair) && <span className={cn("pointer-events-none absolute top-[calc(100%+5px)] right-[16%] left-[16%] h-[3px] rounded-[3px] @max-[35rem]:top-[calc(100%+3px)] @max-[35rem]:h-[2.5px]",markerColor)} data-group={group} aria-hidden/>}
        </div>;
      })}
    </div>
  </div>;
}
