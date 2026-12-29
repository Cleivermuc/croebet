import { Club, Diamond, Heart, Spade, Star } from "lucide-react";
import { cachetaRanks, rankOf, suitOf } from "@croebet/shared";

const suits=[
  [Club,"text-flip-green"],
  [Spade,"text-flip-blue"],
  [Diamond,"text-flip-yellow"],
  [Heart,"text-flip-pink"],
] as const;

export function Face({id,wild=false}:{id?:number;wild?:boolean}){
  if(id===undefined)return <span aria-hidden data-table-card-face="" className="ct-face ct-back">
    <span className="ct-back-inset"><Club strokeWidth={1.4}/></span>
  </span>;
  const suit=suitOf(id), [Icon,color]=suits[suit], rank=cachetaRanks[rankOf(id)];
  return <span aria-hidden data-table-card-face="" className={"ct-face "+color} data-wild={wild || undefined}>
    <svg viewBox="0 0 100 150" preserveAspectRatio="none" className="ct-print">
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
