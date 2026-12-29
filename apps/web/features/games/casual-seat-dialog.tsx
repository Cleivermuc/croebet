
"use client";

import { useRef, useState } from "react";
import { Dice5, Plus, Trash2 } from "lucide-react";

import {
  botDifficultyLabels,
  botDifficultySchema,
  lobbySchema,
  type BotDifficulty,
  type CasualSeatCommand,
  type Lobby,
  type MatchParticipant,
} from "@croebet/shared";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { managementRequest } from "@/features/admin/management-api";
import { randomUUID } from "@/lib/uuid";
import { cn } from "@/lib/utils";

const suggestedBotNames = [
  "João",
  "Ana",
  "Marx",
  "Lenin",
  "Botias",
  "Botson",
  "Robson",
  "Jorge",
  "Cleber",
  "Botinaldo",
  "Bortolomeu",
  "José",
];

type SeatFormProps = {
  lobby: Lobby;
  kind: "bot" | "guest";
  difficulty?: boolean;
  player?: MatchParticipant;
  onSave: (lobby: Lobby) => void;
};

type PendingAction = "add" | "edit" | "remove";

function getAvailableBotNames(lobby: Lobby) {
  const usedNames = new Set(
    lobby.participants.map((person) =>
      person.displayName.trim().toLowerCase(),
    ),
  );

  return suggestedBotNames.filter(
    (name) => !usedNames.has(name.toLowerCase()),
  );
}

function getRandomBotName(lobby: Lobby, currentName = "") {
  const availableNames = getAvailableBotNames(lobby).filter(
    (name) => name.toLowerCase() !== currentName.trim().toLowerCase(),
  );

  if (!availableNames.length) return currentName;

  return availableNames[
    Math.floor(Math.random() * availableNames.length)
  ];
}

export function CasualSeatForm({
  lobby,
  kind,
  difficulty,
  player,
  onSave,
}: SeatFormProps) {
  const isBot = kind === "bot";
  const isEditing = !!player;

  const [name, setName] = useState(
    () =>
      player?.displayName ??
      (isBot ? getRandomBotName(lobby) : ""),
  );

  const [level, setLevel] = useState<BotDifficulty>(
    player?.difficulty ?? "medium",
  );

  const [busy, setBusy] = useState<PendingAction | null>(null);
  const [error, setError] = useState("");

  const pending = useRef<CasualSeatCommand | null>(null);
  const submitting = useRef(false);

  const availableNames = getAvailableBotNames(lobby).filter(
    (candidate) =>
      candidate.toLowerCase() !== name.trim().toLowerCase(),
  );

  const submitLabel = isEditing
    ? "Salvar alterações"
    : isBot
      ? "Adicionar bot"
      : "Adicionar jogador";

  async function save(change: CasualSeatCommand["change"]) {
    if (submitting.current) return;

    submitting.current = true;
    setBusy(change.type);
    setError("");

    if (
      !pending.current ||
      pending.current.expectedVersion !== lobby.version ||
      JSON.stringify(pending.current.change) !== JSON.stringify(change)
    ) {
      pending.current = {
        commandId: randomUUID(),
        expectedVersion: lobby.version,
        change,
      };
    }

    try {
      const next = await managementRequest(
        `/matches/${lobby.code}/casual-seat`,
        lobbySchema,
        "POST",
        pending.current,
      );

      pending.current = null;
      onSave(next);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível alterar a vaga.",
      );
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  }

  function randomizeName() {
    setName((current) => getRandomBotName(lobby, current));
    setError("");
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();

        const trimmedName = name.trim();

        if (!trimmedName || busy) return;

        const settings =
          kind === "bot"
            ? {
                kind,
                name: trimmedName,
                ...(difficulty ? { difficulty: level } : {}),
              }
            : {
                kind,
                name: trimmedName,
              };

        void save(
          player
            ? {
                type: "edit",
                participantId: player.userId,
                settings,
              }
            : {
                type: "add",
                settings,
              },
        );
      }}
    >
      <Field>
        {isBot ? "Nome do bot" : "Nome do jogador local"}

        <div className="flex items-center gap-2">
          <Input
            required
            value={name}
            maxLength={40}
            disabled={busy !== null}
            placeholder={isBot ? "Nome do bot" : "Nome do jogador"}
            className="min-w-0 flex-1"
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
          />

          {isBot && (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="shrink-0"
              disabled={busy !== null || !availableNames.length}
              aria-label="Sortear nome do bot"
              title="Sortear nome do bot"
              onClick={randomizeName}
            >
              <Dice5 className="size-5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </Field>

      {isBot && difficulty && (
        <fieldset
          disabled={busy !== null}
          className="grid min-w-0 gap-2"
        >
          <legend className="mb-2 text-sm font-medium">
            Dificuldade
          </legend>

          <div className="flex gap-1 rounded-panel bg-contrast/5 p-1">
            {botDifficultySchema.options.map((option) => (
              <Button
                key={option}
                type="button"
                variant={level === option ? "secondary" : "ghost"}
                aria-pressed={level === option}
                disabled={busy !== null}
                className={cn(
                  "min-w-0 flex-1",
                  level !== option && "text-muted",
                )}
                onClick={() => {
                  setLevel(option);
                  setError("");
                }}
              >
                {botDifficultyLabels[option]}
              </Button>
            ))}
          </div>
        </fieldset>
      )}

      {error && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="grid gap-2 border-t border-contrast/6 pt-4">
        <Button
          type="submit"
          className="w-full"
          loading={busy === "add" || busy === "edit"}
          disabled={busy !== null || !name.trim()}
        >
          {!isEditing && (
            <Plus className="size-4" aria-hidden="true" />
          )}

          {submitLabel}
        </Button>

        {player && (
          <Button
            type="button"
            variant="ghost"
            className="w-full text-destructive"
            loading={busy === "remove"}
            disabled={busy !== null}
            onClick={() =>
              void save({
                type: "remove",
                participantId: player.userId,
              })
            }
          >
            <Trash2 className="size-4" aria-hidden="true" />

            {isBot ? "Remover bot" : "Remover jogador"}
          </Button>
        )}
      </div>
    </form>
  );
}

export function CasualSeatDialog({
  onClose,
  ...props
}: Omit<SeatFormProps, "kind"> & {
  player: MatchParticipant;
  onClose: () => void;
}) {
  const isBot = props.player.bot;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>
          {isBot ? "Editar bot" : "Editar jogador local"}
        </DialogTitle>

        <div className="mt-5">
          <CasualSeatForm
            key={props.player.userId}
            {...props}
            kind={isBot ? "bot" : "guest"}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
