import { Check, Lock, Star, X } from "lucide-react";
import type { AdedonhaView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { ProfileAvatar, type ProfileIdentity } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";

type RevealedWord = NonNullable<AdedonhaView["reveal"]>["words"][number];

type WordCardProps = {
  text: string;
  own: boolean;
  rejected: boolean;
  onToggle?: () => void;
  locked: boolean;
} | {
  word: RevealedWord;
  profile: (seat: number) => ProfileIdentity;
};

const appearance = {
  valid: { card: "border-tertiary bg-tertiary/12", accent: "text-tertiary", icon: Check, label: "Válida" },
  invalid: { card: "border-brand bg-brand/12", accent: "text-brand", icon: X, label: "Inválida" },
  own: { card: "border-none bg-surface", accent: "text-muted", icon: Lock, label: "Sua palavra" },
};

const authorNames = new Intl.ListFormat("pt-BR");

export function WordCard(props: WordCardProps) {
  const result = "word" in props ? props : undefined;
  const vote = "text" in props ? props : undefined;
  const word = result?.word;
  const authors = result?.word.authors.map(result.profile) ?? [];
  const status = vote?.own ? "own" : word?.valid === false || vote?.rejected ? "invalid" : "valid";
  const { card, accent, icon: Icon, label } = appearance[status];
  const text = word?.text ?? vote?.text;
  const resultLabel = word?.valid
    ? word.authors.length > 1 ? "Repetida" : word.special ? "Especial" : "Aprovada"
    : label;

  const frame = cn(
    "relative isolate flex h-full min-h-44 w-full min-w-0 flex-col items-stretch justify-start gap-0",
    "overflow-hidden rounded-panel border-2 inset-shadow-[0_0_1.5rem] inset-shadow-contrast/24 p-3 text-center text-base font-normal",
    "motion-safe:transition-[background-color,border-color,transform] motion-safe:duration-150",
    card
  );

  const content = <>
    <span className="flex min-h-7 flex-wrap items-start justify-between gap-x-2 gap-y-1 text-left">
      {result && <span className="flex min-w-0 flex-1 items-center gap-1">
        <span className="flex max-w-20 shrink-0 flex-wrap gap-1">
          {authors.map((author, index) => (
            <ProfileAvatar key={result.word.authors[index]} profile={author} size="xs" />
          ))}
        </span>
        <span className="min-w-0 wrap-anywhere text-sm">
          {authorNames.format(authors.map(author => author.name))}
        </span>
      </span>}
      {word?.points !== undefined && <span className={cn("shrink-0 text-lg font-semibold tabular-nums", accent)}>
        {word.points > 0 ? "+" : ""}{word.points}<span className="sr-only"> pts</span>
      </span>}
    </span>

    <span className="flex flex-1 items-center justify-center py-4">
      <span className="min-w-0 wrap-anywhere text-2xl leading-tight font-semibold text-contrast">{text}</span>
    </span>

    <span className="flex min-h-4 items-end justify-between gap-2 text-left">
      <span className="min-w-0">
        {vote?.own && <span className="text-sm text-muted">{label}</span>}
        {result && !!word?.votes?.length && (
          <span role="list" aria-label="Votos em ordem de registro" className="flex flex-wrap gap-x-1.5 gap-y-1">
            {word.votes.map(({ seat, rejected }) => {
              const voter = result.profile(seat);
              const VoteIcon = rejected ? X : Check;
              const description = `${voter.name} votou ${rejected ? "contra" : "a favor"}`;
              return (
                <span key={seat} role="listitem" title={description} className="relative shrink-0">
                  <ProfileAvatar profile={voter} size="xs" />
                  <span aria-hidden="true" className={cn(
                    "absolute -right-0.5 bottom-0 z-10 grid size-3 place-items-center rounded-full text-white ring-1 ring-surface",
                    rejected ? "bg-brand" : "bg-tertiary",
                  )}>
                    <VoteIcon className="size-2.5" strokeWidth={2.5} />
                  </span>
                  <span className="sr-only">{description}</span>
                </span>
              );
            })}
          </span>
        )}
      </span>
      <span className={cn("inline-flex shrink-0 items-center gap-1", accent)}>
        {word?.valid && word.special && <Star className="size-3.5 fill-ranking-gold text-ranking-gold" aria-hidden="true" />}
        <Icon className="size-8" strokeWidth={1.5} aria-hidden="true" />
        {!vote?.own && <span className="sr-only">{resultLabel}</span>}
      </span>
    </span>
  </>;

  if (!vote?.onToggle || vote.own) return <div className={frame}>{content}</div>;

  return (
    <Button
      variant="flat"
      disabled={vote.locked}
      aria-pressed={vote.rejected}
      aria-label={`Marcar "${text}" como inválida`}
      onClick={vote.onToggle}
      className={cn(
        frame,
        "select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-contrast/50",
        "enabled:active:scale-[0.98] disabled:opacity-100",
        vote.rejected
          ? "hover:border-brand hover:bg-brand/15"
          : "hover:border-tertiary hover:bg-tertiary/15"
      )}
    >
      {content}
    </Button>
  );
}
