import type { ReactNode } from "react";
import {
  Check,
  Copy,
  Lock,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";
import type { AdedonhaView } from "@croebet/shared";
import { cn } from "@/lib/utils";

type RevealedWord =
  NonNullable<AdedonhaView["reveal"]>["words"][number];

type WordStatus =
  | "valid"
  | "invalid"
  | "own"
  | "repeated"
  | "special";

const appearance: Record<
  WordStatus,
  {
    card: string;
    footer: string;
    icon: LucideIcon;
    label: string;
  }
> = {
  valid: {
    card: "border-tertiary bg-tertiary/12",
    footer: "bg-tertiary text-white",
    icon: Check,
    label: "Válida",
  },
  invalid: {
    card: "border-brand bg-brand/12",
    footer: "bg-brand text-white",
    icon: X,
    label: "Inválida",
  },
  own: {
    card: "border-contrast/10 bg-surface",
    footer: "bg-contrast/5 text-muted",
    icon: Lock,
    label: "Sua palavra",
  },
  repeated: {
    card: "border-contrast/10 bg-surface",
    footer: "bg-contrast/5 text-muted",
    icon: Copy,
    label: "Repetida",
  },
  special: {
    card: "border-ranking-gold/30 bg-ranking-gold/5",
    footer: "bg-ranking-gold/10 text-ranking-gold",
    icon: Star,
    label: "Especial",
  },
};

const frame = cn(
  "relative isolate flex h-full w-full min-w-0",
  "justify-self-center flex-col",
  "overflow-hidden rounded-panel border text-center",
  "motion-safe:transition-[background-color,border-color,transform]",
  "motion-safe:duration-150"
);

function WordContent({
  text,
  children,
}: {
  text: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-h-28 flex-1 flex-col",
        "items-center justify-center gap-2 px-4 py-6"
      )}
    >
      <span
        className={cn(
          "block w-full wrap-anywhere",
          "text-2xl leading-tight font-semibold",
          "text-contrast sm:text-3xl"
        )}
      >
        {text}
      </span>

      {children}
    </div>
  );
}

function WordFooter({
  status,
  label,
  points,
}: {
  status: WordStatus;
  label?: string;
  points?: number;
}) {
  const style = appearance[status];
  const Icon = style.icon;

  return (
    <div
      className={cn(
        "flex min-h-11 shrink-0 flex-wrap",
        "items-center justify-center gap-x-2 gap-y-1",
        "px-3 py-2.5 text-sm font-medium",
        "motion-safe:transition-colors",
        "motion-safe:duration-150",
        style.footer
      )}
    >
      <Icon
        className={cn(
          "size-4 shrink-0",
          status === "special" && "fill-current"
        )}
        strokeWidth={2.5}
        aria-hidden="true"
      />

      <span>{label ?? style.label}</span>

      {points !== undefined && (
        <>
          <span className="opacity-40" aria-hidden="true">
            ·
          </span>

          <span className="font-semibold tabular-nums">
            {points} pts
          </span>
        </>
      )}
    </div>
  );
}

export function VoteCard({
  text,
  own,
  rejected,
  onToggle,
  locked,
}: {
  text: string;
  own: boolean;
  rejected: boolean;
  onToggle?: () => void;
  locked: boolean;
}) {
  const status: WordStatus = own
    ? "own"
    : rejected
      ? "invalid"
      : "valid";

  const style = appearance[status];

  const content = (
    <>
      <WordContent text={text} />
      <WordFooter status={status} />
    </>
  );

  if (own || !onToggle) {
    return (
      <div className={cn(frame, style.card)}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={locked}
      aria-pressed={rejected}
      aria-label={`Marcar "${text}" como inválida`}
      onClick={onToggle}
      className={cn(
        frame,
        style.card,
        "cursor-pointer select-none",
        "focus-visible:outline-2",
        "focus-visible:outline-offset-4",
        "focus-visible:outline-contrast/50",
        "enabled:active:scale-[0.98]",
        "disabled:cursor-default",
        rejected
          ? "enabled:hover:border-destructive/60 enabled:hover:bg-destructive/10"
          : "enabled:hover:border-contrast/25 enabled:hover:bg-contrast/5"
      )}
    >
      {content}
    </button>
  );
}

export function RevealCard({
  word,
  authors,
}: {
  word: RevealedWord;
  authors: string;
}) {
  const repeated = word.authors.length > 1;

  const status: WordStatus = !word.valid
    ? "invalid"
    : repeated
      ? "repeated"
      : word.special
        ? "special"
        : "valid";

  const style = appearance[status];

  return (
    <div className={cn(frame, style.card)}>
      <WordContent text={word.text}>
        <span className="text-xs text-muted wrap-anywhere">
          {authors}
        </span>

        <span className="text-xs text-muted tabular-nums">
          {word.favor} a favor · {word.against} contra
        </span>
      </WordContent>

      <WordFooter
        status={status}
        label={status === "valid" ? "Aprovada" : undefined}
        points={word.points}
      />
    </div>
  );
}