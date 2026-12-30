"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import type { PersonalMatches } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { randomUUID } from "@/lib/uuid";
import { GameCover } from "./game-cover";
import { useGameLinks } from "./game-links";
import { reviewLobbyIdea } from "./match-api";
import { useGameAudio } from "./use-game-audio";

type Item = PersonalMatches["items"][number];
type Idea = NonNullable<Item["pendingIdeas"]>[number];
const noticeKey = (code: string, name: string) => `${code}:${name}`;
const noticeId = (code: string, name: string) => `lobby-idea:${noticeKey(code, name)}`;

export function useLobbyIdeas(items: Item[]) {
  const { play } = useGameAudio("notifications");
  const games = useGameLinks();
  const coverFor = useEffectEvent((gameId: Item["game"]) =>
    games.find(game => (game.moduleId ?? game.slug) === gameId)?.imageUrl ?? null,
  );
  const shown = useRef(new Map<string, boolean>());
  const dismissed = useRef(new Set<string>());

  useEffect(() => {
    const active = new Set<string>();
    for (const item of items) {
      for (const idea of item.pendingIdeas ?? []) {
        const key = noticeKey(item.code, idea.name);
        active.add(key);
        const full = !!item.ideasFull;
        const id = noticeId(item.code, idea.name);
        const previousFull = shown.current.get(key);
        const isNew = previousFull === undefined;
        shown.current.set(key, full);
        if (dismissed.current.has(key)) continue;
        // Re-render an open toast only if `ideasFull` changed; play sound only once.
        if (isNew || previousFull !== full) {
          toast.custom(
            () => (
              <LobbyIdeaNotice
                item={item}
                idea={idea}
                coverUrl={coverFor(item.game)}
                onDismiss={() => {
                  dismissed.current.add(key);
                  toast.dismiss(id);
                }}
              />
            ),
            { id, duration: Infinity, className: "overflow-hidden p-0!" },
          );
          if (isNew) play("invite");
        }
      }
    }
    for (const key of shown.current.keys()) {
      if (!active.has(key)) {
        toast.dismiss(`lobby-idea:${key}`);
        shown.current.delete(key);
        dismissed.current.delete(key);
      }
    }
  }, [items, play]);

  useEffect(() => {
    const current = shown.current;
    const closed = dismissed.current;
    return () => {
      for (const key of current.keys()) toast.dismiss(`lobby-idea:${key}`);
      current.clear();
      closed.clear();
    };
  }, []);
}

function LobbyIdeaNotice({
  item,
  idea,
  coverUrl,
  onDismiss,
}: {
  item: Item;
  idea: Idea;
  coverUrl: string | null;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function respond(accept: boolean) {
    if (busy || (accept && item.ideasFull)) return;
    setBusy(true);
    try {
      await reviewLobbyIdea(item.code, idea.name, accept, randomUUID());
      onDismiss();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível responder à sugestão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="alert" className="relative min-w-0 flex-1 space-y-3 p-4">
      <div className="flex items-center gap-3">
        <GameCover imageUrl={coverUrl} name={item.gameName} alt="" className="size-15 shrink-0 rounded-panel" iconClassName="size-6" />
        <div className="min-w-0 pe-7">
          <p className="min-w-0 break-words text-base font-semibold">{item.gameName}</p>
          <p className="mt-1 break-words text-sm text-muted">
            <span className="font-medium text-foreground">{idea.by}</span> sugeriu a categoria{" "}
            <span className="font-medium text-foreground">{idea.name}</span>.
          </p>
          {item.ideasFull && (
            <p className="mt-1 text-xs text-muted">Lista cheia. Remova uma categoria para aceitar.</p>
          )}
        </div>
      </div>
      <Button
        variant="flat"
        size="icon-sm"
        className="absolute end-2 top-2"
        aria-label={`Fechar aviso da sugestão ${idea.name}`}
        onClick={onDismiss}
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={busy} aria-label={`Recusar ${idea.name}`} onClick={() => void respond(false)}>
          Recusar
        </Button>
        <Button variant="tertiary" disabled={busy || item.ideasFull} aria-label={`Aceitar ${idea.name}`} onClick={() => void respond(true)}>
          Aceitar
          <Check className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
