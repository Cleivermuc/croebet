import type { CSSProperties, ReactNode } from "react";
import { Star } from "lucide-react";
import type { AdedonhaView } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { bebasNeue } from "../codenames/typography";

type RevealedWord = NonNullable<AdedonhaView["reveal"]>["words"][number];

const frame = "flex h-full min-h-32 w-full min-w-0 flex-col justify-between gap-2 rounded-panel p-3 text-left inset-ring-3";
const tone = {
  valid: "inset-ring-tertiary",
  invalid: "inset-ring-brand",
  neutral: "inset-ring-transparent",
};

function Word({ children }: { children: string }) {
  return <span className={cn(bebasNeue.className,
    "block w-full rounded-sm bg-contrast/6 px-2 pt-3 pb-2 text-center text-3xl leading-none font-normal text-foreground uppercase wrap-anywhere")}>{children}</span>;
}

/** The author stays hidden until the vote closes; only the owner recognizes their word. */
export function VoteCard({ text, own, rejected, disabled, onToggle }: {
  text: string; own: boolean; rejected: boolean; disabled: boolean; onToggle?: () => void;
}) {
  const label = own ? "Sua palavra" : rejected ? "Inválida" : "Válida";
  const ring = own ? tone.neutral : rejected ? tone.invalid : tone.valid;
  const content = <>
    <Badge size="sm" variant="secondary" className={own ? undefined : rejected ? "bg-brand/15" : "bg-tertiary/15"}>{label}</Badge>
    <Word>{text}</Word>
    <span aria-hidden="true" className="h-4" />
  </>;
  if (own || !onToggle) return <Card className={cn(frame, ring)}>{content}</Card>;
  return <Button variant="flat" disabled={disabled} aria-pressed={rejected} aria-label={`${text}: ${label.toLowerCase()}. Trocar voto`}
    onClick={onToggle} className={cn(frame, "h-full items-stretch border-0 bg-surface whitespace-normal hover:bg-contrast/12 disabled:opacity-100",
      ring)}>{content}</Button>;
}

export function RevealCard({ word, index, authors }: { word: RevealedWord; index: number; authors: ReactNode }) {
  return <Card style={{ "--word-index": index } as CSSProperties} className={cn(frame, word.valid ? tone.valid : tone.invalid,
    "motion-safe:animate-codenames-reveal motion-safe:[animation-delay:calc(var(--word-index)*40ms)]")}>
    <span className="flex min-w-0 items-center justify-between gap-2 text-sm font-semibold">
      <span className="min-w-0 wrap-anywhere">{authors}</span>
      {word.special && <span role="img" aria-label="Palavra especial" title="Palavra especial"
        className="shrink-0 motion-safe:animate-adedonha-star"><Star className="size-4 fill-ranking-gold text-ranking-gold" aria-hidden="true" /></span>}
    </span>
    <Word>{word.text}</Word>
    <span className="flex min-h-4 items-center justify-between gap-2 text-xs">
      <span role="img" aria-label={`${word.favor} a favor, ${word.against} contra`} className="flex flex-wrap gap-1">
        {Array.from({ length: word.favor + word.against }, (_, vote) => <span key={vote}
          className={cn("size-2.5 rounded-full", vote < word.favor ? "bg-tertiary" : "bg-brand")} />)}
      </span>
      <Badge size="sm" variant="secondary" className={word.valid ? "bg-tertiary/15" : "bg-brand/15"}>
        {word.valid ? "Valeu" : "Anulada"}
      </Badge>
    </span>
  </Card>;
}
