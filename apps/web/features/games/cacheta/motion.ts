import {useRef,type RefObject} from "react";
import type {CachetaView} from "@croebet/shared";
import {gsap} from "gsap";
import {cardFace,floatingPiece,relativeRect,useTableTimeline,type Rect,type Timeline,type TableMotionOptions} from "../table-2d/motion";

export type Release={step:number;rect:Rect;angle:number};
const pile=(board:HTMLElement,name:string)=>board.querySelector<HTMLElement>(`[data-ct-pile="${name}"]`);
function capture(board:HTMLElement){
  const bounds=board.getBoundingClientRect();
  const snapshot=(element:HTMLElement|null)=>element?{element,rect:relativeRect(element,bounds)}:null;
  const cards=Array.from(board.querySelectorAll<HTMLElement>("[data-slot-card]"),el=>({
    id:Number(el.dataset.slotCard),element:el,rect:relativeRect(el,bounds),
  }));
  const discard=snapshot(pile(board,"discard"));
  const stock=snapshot(pile(board,"stock"));
  const back=stock?cardFace(stock.element):null;
  const opponents=new Map<number,{element:HTMLElement;rect:Rect}>();
  for(const el of board.querySelectorAll<HTMLElement>("[data-ct-bot]")){
    opponents.set(Number(el.dataset.ctBot),{element:el,rect:relativeRect(el,bounds)});
  }
  const seats=new Map<number,Rect>();
  for(const el of board.querySelectorAll<HTMLElement>("[data-table-seat]")){
    seats.set(Number(el.dataset.tableSeat),relativeRect(el,bounds));
  }
  const winCards=Array.from(board.querySelectorAll<HTMLElement>("[data-ct-win-card]"),el=>({
    id:Number(el.dataset.ctWinCard),element:el,rect:relativeRect(el,bounds),
  }));
  return {stock,back,discard,topArt:discard?cardFace(discard.element):null,vira:snapshot(pile(board,"vira")),cards,opponents,seats,winCards,
    opponent:(seat:number)=>snapshot(board.querySelector<HTMLElement>(`[data-ct-bot="${seat}"]`))};
}

function flight(board:HTMLElement,tl:Timeline,from:Rect,to:Rect,art:HTMLElement,back:HTMLElement|null,at:number,duration:number,angle:number){
  const copy=art.cloneNode(true) as HTMLElement;
  const piece=floatingPiece(board,copy,from);
  if(!piece)return;
  piece.dataset.ctFlight="";
  piece.style.borderRadius="16% / 10.66%";
  const tilt=angle || (to.left>=from.left?1:-1)*7;
  const middle=duration*.44;
  const rise=Math.min(52,Math.hypot(from.left-to.left,from.top-to.top)*.15);
  const scale=Math.max(from.width,to.width)*1.12;
  gsap.set(piece,{visibility:"hidden",transformPerspective:720,rotation:angle});
  tl.set(piece,{visibility:"visible"},at)
    .to(piece,{x:(from.left+to.left)/2+(from.width+to.width)/4-scale/2,
      y:(from.top+to.top)/2+(from.height+to.height)/4-scale*.75-rise,
      width:scale,height:scale*1.5,rotation:tilt,rotationX:-9,boxShadow:"0 18px 22px #0005",
      duration:middle,ease:"power1.in"},at)
    .to(piece,{x:to.left,y:to.top,width:to.width,height:to.height,rotation:0,rotationX:0,
      boxShadow:"0 1px 2px #0002",duration:duration-middle,ease:"power2.out"},at+middle)
    .set(piece,{visibility:"hidden"},at+duration);
  if(back){
    const reverse=back.cloneNode(true) as HTMLElement;
    piece.append(reverse);
    tl.to(piece,{rotationY:90,duration:middle,ease:"power1.in"},at)
      .set(reverse,{visibility:"hidden"},at+middle)
      .set(piece,{rotationY:-90},at+middle)
      .to(piece,{rotationY:0,duration:duration-middle,ease:"power2.out"},at+middle);
  }
}

function reveal(tl:Timeline,element:HTMLElement,at:number){
  gsap.set(element,{opacity:0});
  tl.set(element,{opacity:1},at)
    .fromTo(element,{scale:.965},{scale:1,duration:.11,ease:"back.out(2)"},at);
}

export function useCachetaMotion(board:RefObject<HTMLElement|null>,s:CachetaView,seat:number|undefined,replay:boolean,
  motion:TableMotionOptions,onAnimating?: (busy:boolean)=>void){
  const release=useRef<Release|null>(null);
  useTableTimeline(board,s.step,`${motion.scope??""}:${seat}:${s.round}`,motion,
    root=>({...capture(root),state:s}),
    (root,tl,prev,view)=>{
      if(s.result?.win && s.result.winner!==null){
        const winnerSeat=s.result.winner;
        const winnerEl=root.querySelector<HTMLElement>(`[data-table-seat="${winnerSeat}"]`);
        if(winnerEl)tl.fromTo(winnerEl,{y:0},{y:-8,duration:.2,repeat:1,yoyo:true,ease:"power2.out"},0);
        if(!replay && prev && view.winCards.length>0){
          const localWin=winnerSeat===seat && prev.cards.length>0;
          const seatRect=prev.opponents.get(winnerSeat)?.rect ?? prev.seats.get(winnerSeat) ?? prev.discard?.rect ?? prev.stock?.rect;
          const backArt=prev.back ?? view.back;
          view.winCards.forEach((item,i)=>{
            const face=cardFace(item.element);
            if(!face)return;
            const origin=localWin
              ? prev.cards.find(c=>c.id===item.id)?.rect ?? seatRect
              : seatRect;
            if(!origin)return;
            const at=i*.045;
            flight(root,tl,origin,item.rect,face,localWin?null:backArt,at,.36,0);
            reveal(tl,item.element,at+.36);
          });
        }
        return;
      }
      const stock=view.stock,discard=view.discard;
      if(!stock || !discard)return;
      const back=view.back ?? prev?.back;
      if(!back)return;
      if(!prev){
        if(s.move!=="deal" || replay)return;
        view.cards.forEach((item,i)=>{
          const face=cardFace(item.element);
          if(!face)return;
          const at=i*.042;
          flight(root,tl,stock.rect,item.rect,face,back,at,.32,0);
          reveal(tl,item.element,at+.32);
        });
        return;
      }
      const before=prev.state;
      const gesture=release.current?.step===before.step?release.current:null;
      release.current=null;
      const actor=before.turn;
      const local=actor===seat && before.hand.length>0;
      const other=view.opponent(actor) ?? prev.opponents.get(actor) ?? null;
      if(s.move==="draw" && before.phase==="draw"){
        const source=s.tookVira!==before.tookVira?view.vira:s.stockCount===before.stockCount?discard:stock;
        const target=local?view.cards.find(c=>!before.hand.includes(c.id)):other;
        if(!source || !target)return;
        const origin=local && gesture?gesture.rect:source.rect;
        const face=local?cardFace(target.element):back;
        if(!face)return;
        const open=source===discard?prev.topArt:source===view.vira?cardFace(source.element):null;
        const flip=local?(source===stock?back:null):open;
        const duration=local && gesture ? .24 : .38;
        flight(root,tl,origin,target.rect,face,flip,0,duration,gesture?.angle??0);
        if(local)reveal(tl,target.element,duration);
        else tl.fromTo(target.element,{scale:1},{scale:1.15,yoyo:true,repeat:1,duration:.08},duration-.06);
      }else if((s.move==="drop" || s.move==="win") && s.top!==null && s.top!==before.top){
        const face=cardFace(discard.element);
        const source=local?gesture?.rect??prev.cards.find(c=>c.id===s.top)?.rect:other?.rect;
        if(!source || !face)return;
        const duration=gesture && Math.abs(source.top-discard.rect.top)<70 ? .17 : .35;
        // Keep the previous public card on the pile until its replacement lands.
        const old=prev.topArt;
        if(old){
          const under=floatingPiece(root,old.cloneNode(true) as HTMLElement,discard.rect);
          if(under)tl.set(under,{visibility:"hidden"},duration);
        }
        flight(root,tl,source,discard.rect,face,local?null:back,0,duration,gesture?.angle??0);
        reveal(tl,discard.element,duration);
      }
    },onAnimating,true,!replay);
  return release;
}
