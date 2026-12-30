import {useEffect,useRef,type RefObject} from "react";
import {relativeRect,cardFace} from "../table-2d/motion";
import type {Release} from "./motion";

type Source="stock"|"discard"|"vira";
type Gestures={
  step:number;canDraw:boolean;canDrop:boolean;
  buy:(source:Source,index:number)=>void;
  discard:(id:number)=>void;
};
type Drag={
  pointer:number;button:HTMLElement;source:HTMLElement;id:number|null;pile?:Source;
  bounds:DOMRect;x:number;y:number;lastX:number;lastY:number;time:number;velocity:number;
  angle:number;ghost?:HTMLElement;target:number;hit:boolean;
};

function near(rect:DOMRect,x:number,y:number,margin:number){
  return x>=rect.left-margin && x<=rect.right+margin && y>=rect.top-margin && y<=rect.bottom+margin;
}

// Pointer capture keeps dragging independent of the table's overlay and fixed action bar.
export function useCachetaDrag(board:RefObject<HTMLElement|null>,release:RefObject<Release|null>,options:Gestures){
  const latest=useRef(options);
  useEffect(()=>{latest.current=options;},[options]);
  useEffect(()=>{
    const host=board.current;
    if(!host)return;
    let drag:Drag|null=null, suppress=false;
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const slots=()=>Array.from(host.querySelectorAll<HTMLElement>("[data-slot-card]"));
    function restore(d:Drag){
      d.source.removeAttribute("data-held");
      host?.removeAttribute("data-ct-aim");
      for(const slot of slots())slot.removeAttribute("data-gap");
      if(d.button.hasPointerCapture(d.pointer))d.button.releasePointerCapture(d.pointer);
    }
    function cancel(){
      if(!drag)return;
      const d=drag;
      drag=null;
      restore(d);
      d.ghost?.remove();
    }
    function down(e:PointerEvent){
      if(!e.isPrimary || e.button!==0 || drag)return;
      suppress=false;
      const button=(e.target as Element).closest<HTMLElement>("button");
      if(!button || button.hasAttribute("disabled"))return;
      const source=button.closest<HTMLElement>("[data-slot-card],[data-ct-pile]");
      if(!source)return;
      const id=source.dataset.slotCard;
      if(!id && !latest.current.canDraw)return;
      const bounds=button.getBoundingClientRect();
      drag={pointer:e.pointerId,button,source,id:id===undefined?null:Number(id),pile:source.dataset.ctPile as Source,
        x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,time:e.timeStamp,velocity:0,
        angle:0,bounds,target:-1,hit:false};
      button.setPointerCapture(e.pointerId);
    }
    function move(e:PointerEvent){
      const d=drag;
      if(!d || e.pointerId!==d.pointer)return;
      const x=e.clientX,y=e.clientY,dx=x-d.x,dy=y-d.y;
      if(!d.ghost && Math.hypot(dx,dy)<6)return;
      if(!d.ghost){
        const art=cardFace(d.button);
        if(!art)return;
        suppress=true;
        const piece=document.createElement("div");
        piece.setAttribute("aria-hidden","true");
        piece.dataset.ctGhost="";
        piece.className="fixed top-0 left-0 z-[65] pointer-events-none origin-[50%_60%] rounded-[16%/10.66%] will-change-transform shadow-[0_14px_28px_#0006]";
        piece.append(art.cloneNode(true));
        piece.style.width=d.bounds.width+"px";
        piece.style.height=d.bounds.height+"px";
        document.body.append(piece);
        d.ghost=piece;
        if(d.id!==null)d.source.dataset.held="";
      }
      e.preventDefault();
      const dt=Math.max(8,e.timeStamp-d.time);
      d.velocity=.25*d.velocity+.75*(y-d.lastY)/dt;
      d.angle=reduced.matches?0:Math.max(-12,Math.min(12,.5*d.angle+(x-d.lastX)*4/dt));
      d.time=e.timeStamp;d.lastX=x;d.lastY=y;
      const scale=reduced.matches?1:1.09;
      d.ghost.style.transform=`translate3d(${d.bounds.left+dx}px,${d.bounds.top+dy-5}px,0) rotate(${d.angle}deg) scale(${scale})`;
      const pile=host?.querySelector<HTMLElement>('[data-ct-pile="discard"]');
      if(d.id!==null && latest.current.canDrop && pile){
        d.hit=near(pile.getBoundingClientRect(),x,y,22);
        if(host)host.dataset.ctAim=d.hit?"hit":"ready";
      }
      const hand=host?.querySelector("[data-ct-row]");
      const items=slots();
      let index=-1, shortest=Infinity;
      if(hand && near(hand.getBoundingClientRect(),x,y,24)){
        items.forEach((item,i)=>{
          const r=item.getBoundingClientRect(), distance=Math.hypot(x-r.x-r.width/2,y-r.y-r.height/2);
          if(distance<shortest){
            shortest=distance;
            index=i+Number(d.id===null && x>r.x+r.width/2);
          }
        });
      }
      if(d.target!==index){
        d.target=index;
        for(const item of items)item.removeAttribute("data-gap");
        if(index>=0 && items.length){
          const target=items[Math.min(index,items.length-1)];
          if(target!==d.source)target.dataset.gap=index>=items.length || (d.id!==null && index>items.indexOf(d.source))?"end":"start";
        }
      }
    }
    function up(e:PointerEvent){
      const d=drag;
      if(!d || d.pointer!==e.pointerId || !host)return;
      drag=null;
      restore(d);
      if(!d.ghost)return;
      const {id,ghost}=d, opts=latest.current;
      const r=relativeRect(ghost,host.getBoundingClientRect());
      const pile=host.querySelector('[data-ct-pile="discard"]')?.getBoundingClientRect();
      const dy=d.y-e.clientY,dx=e.clientX-d.x;
      const aimed=pile && Math.abs(e.clientX-pile.left-pile.width/2)<Math.max(65,Math.abs(d.x-pile.left-pile.width/2)+15);
      const fling=d.target<0 && aimed && dy>Math.max(74,d.bounds.height*.85) && dy>Math.abs(dx)*.75 && d.velocity<-.62 && e.timeStamp-d.time<85;
      if((id!==null && opts.canDrop && (d.hit || fling)) || (id===null && opts.canDraw && d.target>=0)){
        release.current={step:opts.step,rect:r,angle:d.angle};
        ghost.remove();
        if(id!==null)opts.discard(id);
        else if(d.pile)opts.buy(d.pile,d.target);
        return;
      }
      const target=slots()[d.target]??d.source;
      const to=target.getBoundingClientRect();
      if(id!==null && d.target>=0 && target!==d.source){
        const origin=ghost.getBoundingClientRect();
        ghost.remove();
        host.querySelector("[data-ct-row]")?.dispatchEvent(new CustomEvent("cacheta-sort",{detail:{id,index:d.target,origin}}));
        return;
      }
      ghost.remove();
      if(!reduced.matches){
        d.button.animate([{transform:`translate(${r.left+host.getBoundingClientRect().left-to.left}px,${r.top+host.getBoundingClientRect().top-to.top}px) rotate(${d.angle}deg)`},{transform:"none"}],
          {duration:200,easing:"cubic-bezier(.2,.84,.24,1.14)"});
      }
    }
    function click(e:MouseEvent){
      if(suppress && e.detail){e.preventDefault();e.stopPropagation();}
      suppress=false;
    }
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")cancel();};
    host.addEventListener("pointerdown",down);
    host.addEventListener("pointermove",move);
    host.addEventListener("pointerup",up);
    host.addEventListener("pointercancel",cancel);
    host.addEventListener("lostpointercapture",cancel);
    host.addEventListener("click",click,true);
    window.addEventListener("blur",cancel);
    window.addEventListener("keydown",escape);
    return ()=>{
      cancel();
      host.removeEventListener("pointerdown",down);
      host.removeEventListener("pointermove",move);
      host.removeEventListener("pointerup",up);
      host.removeEventListener("pointercancel",cancel);
      host.removeEventListener("lostpointercapture",cancel);
      host.removeEventListener("click",click,true);
      window.removeEventListener("blur",cancel);
      window.removeEventListener("keydown",escape);
    };
  },[board,release,options.step]);
}
