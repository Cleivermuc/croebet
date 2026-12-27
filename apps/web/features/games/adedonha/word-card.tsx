import { Check, Copy, Star, X } from "lucide-react";
import type { AdedonhaView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { bebasNeue } from "../typography";

type RevealedWord = NonNullable<AdedonhaView["reveal"]>["words"][number];
const frame = "flex h-full min-h-28 w-full min-w-0 flex-col items-center justify-center gap-2 rounded-panel p-3 text-center";

function Word({ children }: { children: string }) {
  return <span className={cn(bebasNeue.className, "block w-full text-3xl leading-none font-normal wrap-anywhere")}>{children}</span>;
}

export function VoteCard({ text, own, rejected, onToggle, locked }: {
  text: string; own: boolean; rejected: boolean; onToggle?: () => void; locked: boolean;
}) {
  const label = own ? "Sua palavra" : rejected ? "Reprovada" : "Válida";
  const tone = rejected && "bg-destructive/10 text-destructive";
  const content = <>
    <Word>{text}</Word>
    <span className={cn("flex items-center gap-1 text-xs font-medium", !rejected && "text-muted")}>
      {rejected && <X className="size-3.5" aria-hidden="true" />}{label}
    </span>
  </>;
  if (!onToggle || own) return <Card className={cn(frame, tone)}>{content}</Card>;
  return <Button variant="flat" disabled={locked} aria-pressed={rejected} aria-label={text}
    onClick={onToggle} className={cn(frame, "border-transparent bg-surface whitespace-normal hover:bg-contrast/10 disabled:opacity-100",
      tone, rejected && "hover:bg-destructive/15")}>{content}</Button>;
}

export function RevealCard({ word, authors }: { word: RevealedWord; authors: string }) {
  const repeated = word.authors.length > 1;
  const Icon = !word.valid ? X : repeated ? Copy : word.special ? Star : Check;
  const label = !word.valid ? "Reprovada" : repeated ? "Repetida" : word.special ? "Especial" : "Aprovada";

  return <Card className={cn(frame, !word.valid && "bg-destructive/10")}>
    <Word>{word.text}</Word>
    <span className="text-xs text-muted wrap-anywhere">{authors}</span>
    <span className={cn("flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-semibold", !word.valid && "text-destructive")}>
      <Icon className={cn("size-3.5", word.special && "fill-ranking-gold text-ranking-gold motion-safe:animate-adedonha-pop")} aria-hidden="true" />
      {label}{word.points !== undefined && <span className="tabular-nums">{word.points} pts</span>}
    </span>
    <span className="text-xs text-muted">{word.favor} a favor · {word.against} contra</span>
  </Card>;
}
