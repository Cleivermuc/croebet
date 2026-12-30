import { Club, Diamond, Heart, Spade, Star } from "lucide-react";
import { cachetaRanks, rankOf, suitOf } from "@croebet/shared";

const suits=[
  [Club,"text-flip-green"],
  [Spade,"text-flip-blue"],
  [Diamond,"text-flip-yellow"],
  [Heart,"text-flip-pink"],
] as const;

export function Face({id,wild=false}:{id?:number;wild?:boolean}){
  if(id===undefined)return <span aria-hidden data-table-card-face="" className="pointer-events-none absolute inset-0 block overflow-hidden rounded-[16%/10.66%] bg-[#181818] font-sans not-italic leading-none text-[#ffffff10] shadow-[0_2px_6px_#0003] [font-feature-settings:'tnum'_0] [font-variant-numeric:proportional-nums] after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_clamp(1px,0.18vw,3px)_#ffffff16] after:content-['']">
    <span className="absolute inset-[8%_11%] grid place-items-center rounded-[13%/9%] bg-[#252525]"><Club strokeWidth={1.4} className="h-auto w-[80%] -rotate-[14deg]"/></span>
  </span>;
  const suit=suitOf(id), [Icon,color]=suits[suit], rank=cachetaRanks[rankOf(id)];
  return <span aria-hidden data-table-card-face="" data-wild={wild || undefined}
    className={"pointer-events-none absolute inset-0 block overflow-hidden rounded-[16%/10.66%] bg-flip-card [[data-theme=light]_&]:bg-[#2c2c2c] font-sans not-italic leading-none shadow-[0_2px_6px_#0003] [font-feature-settings:'tnum'_0] [font-variant-numeric:proportional-nums] after:absolute after:inset-0 after:rounded-[inherit] after:shadow-[inset_0_0_0_clamp(1px,0.18vw,3px)_#ffffff16] after:content-[''] data-[wild]:after:shadow-[inset_0_0_0_2px_#f8ce62] "+color}>
    <svg viewBox="0 0 100 150" preserveAspectRatio="none" className="block h-full w-full overflow-hidden">
      <text x="14" y="31" fontSize="17" fill="currentColor" fontWeight="580">{rank}</text>
      <g transform={suit===2?"translate(22.5 0) scale(.7 1)":undefined}>
        <Icon x="64" y="14" width="22" height="22" strokeWidth={suit===2?2.6:2.15}/>
      </g>
      {wild && <Star x="40" y="16" width="17" height="17" fill="#f8ce62" stroke="#f8ce62"/>}
      <text x="49" y="154" fontSize="121" textAnchor="middle" fontWeight="500"
        fill="currentColor" textLength={rank==="10"?108:undefined} lengthAdjust="spacingAndGlyphs">{rank}</text>
    </svg>
  </span>;
}
