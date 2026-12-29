
"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import {
  commandResultSchema,
  lobbyPlayersSchema,
  type Lobby,
  type LobbyPlayers,
} from "@croebet/shared";

import { cn } from "@/lib/utils";
import { randomUUID } from "@/lib/uuid";
import { managementRequest } from "@/features/admin/management-api";
import {
  ProfileAvatar,
  ProfileLink,
} from "@/features/profile/profile-link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { SearchInput } from "@/components/ui/search-input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";

import { CasualSeatForm } from "./casual-seat-dialog";
import { gameUrl } from "./game-url";
import { realtimeRequest } from "./realtime";

type ParticipantKind = "online" | "guest" | "bot";

type InvitePlayersProps = {
  gameSlug: string;
  code: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allowProfiles?: boolean;
  allowLocalPlayers?: boolean;
  editableSeats?: {
    lobby: Lobby;
    localPlayers: boolean;
    botDifficulty?: boolean;
  };
  onLobbyChange?: (lobby: Lobby) => void;
};

const participantKinds = [
  { value: "online", label: "Online", icon: Users },
  { value: "guest", label: "Local", icon: UserRound },
  { value: "bot", label: "Bot", icon: Bot },
] as const;

export function InvitePlayers({
  gameSlug,
  code,
  open,
  onOpenChange,
  allowProfiles = true,
  allowLocalPlayers = false,
  editableSeats,
  onLobbyChange,
}: InvitePlayersProps) {
  const [kind, setKind] = useState<ParticipantKind>("online");
  const [localName, setLocalName] = useState("");
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<LobbyPlayers | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  const availableKinds = participantKinds.filter(({ value }) => {
    if (value === "online") return true;
    if (value === "guest") return !!editableSeats?.localPlayers;

    return !!editableSeats;
  });

  const activeKind = availableKinds.some(({ value }) => value === kind)
    ? kind
    : "online";

  const showSeatForm =
    editableSeats &&
    (activeKind === "bot" || activeKind === "guest");

  useEffect(() => {
    if (!open || !allowProfiles || activeKind !== "online") return;

    let active = true;

    async function load() {
      setLoading(true);

      try {
        const result = await managementRequest(
          `/matches/${code}/players?q=${encodeURIComponent(query)}`,
          lobbyPlayersSchema,
        );

        if (active) {
          setPlayers(result);
          setError("");
        }
      } catch (reason) {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Não foi possível buscar jogadores.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    const debounce = window.setTimeout(() => void load(), 200);
    const refresh = window.setInterval(() => void load(), 15000);

    return () => {
      active = false;
      window.clearTimeout(debounce);
      window.clearInterval(refresh);
    };
  }, [code, open, query, allowProfiles, activeKind]);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setKind("online");
      setQuery("");
      setLocalName("");
      setPlayers(null);
      setError("");
      setLoading(false);
    }

    onOpenChange(nextOpen);
  }

  async function invite(userId: string) {
    if (sending) return;

    setSending(userId);

    try {
      await realtimeRequest(
        {
          type: "invite",
          code,
          input: { targetUserId: userId },
        },
        commandResultSchema,
      );

      setPlayers((current) =>
        current && {
          ...current,
          items: current.items.map((person) =>
            person.userId === userId
              ? { ...person, invited: true }
              : person,
          ),
        },
      );

      toast.success("Convite enviado.");
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : "Não foi possível enviar o convite.",
      );
    } finally {
      setSending(null);
    }
  }

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${gameUrl(gameSlug, { code })}`,
      );

      toast.success("Link de convite copiado.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  }

  async function addLocalPlayer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (sending || !localName.trim()) return;

    setSending("local");

    try {
      await managementRequest(
        `/matches/${code}/local-player`,
        commandResultSchema,
        "POST",
        {
          commandId: randomUUID(),
          name: localName.trim(),
        },
      );

      setLocalName("");
      toast.success("Jogador local adicionado.");
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : "Não foi possível adicionar o jogador.",
      );
    } finally {
      setSending(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="overflow-visible"
      >
        <DialogTitle>
          {editableSeats
            ? "Adicionar participante"
            : "Convidar jogadores"}
        </DialogTitle>

        <div className="mt-4 flex min-w-0 flex-col">
          {editableSeats && (
            <div
              role="group"
              aria-label="Tipo de participante"
              className="flex gap-1 rounded-panel bg-contrast/6 p-1 mb-4"
            >
              {availableKinds.map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant={activeKind === value ? "secondary" : "ghost"}
                  aria-pressed={activeKind === value}
                  onClick={() => setKind(value)}
                  className={cn(
                    "h-auto min-w-0 flex-1",
                    activeKind !== value && "text-muted",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" /> {label}
                </Button>
              ))}
            </div>
          )}

          {showSeatForm ? (
            <CasualSeatForm
              key={activeKind}
              lobby={editableSeats.lobby}
              kind={activeKind}
              difficulty={editableSeats.botDifficulty}
              onSave={(lobby) => {
                onLobbyChange?.(lobby);
                handleOpenChange(false);
              }}
            />
          ) : (
            <>
              {allowLocalPlayers && !editableSeats && (
                <form
                  className="grid gap-3"
                  onSubmit={addLocalPlayer}
                >
                  <Field>
                    Nome do jogador local

                    <Input
                      maxLength={40}
                      value={localName}
                      placeholder="Nome do jogador"
                      onChange={(event) =>
                        setLocalName(event.target.value)
                      }
                    />
                  </Field>

                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!!sending || !localName.trim()}
                    loading={sending === "local"}
                  >
                    <UserPlus
                      className="size-4"
                      aria-hidden="true"
                    />
                    Adicionar neste aparelho
                  </Button>
                </form>
              )}

              {allowProfiles && (
                <div className="flex min-w-0 flex-col gap-3">
                  <SearchInput
                    aria-label="Encontrar jogadores"
                    placeholder="Buscar jogadores..."
                    value={query}
                    maxLength={80}
                    onChange={(event) => setQuery(event.target.value)}
                  />

                  {error && (
                    <p
                      role="alert"
                      className="text-sm text-destructive"
                    >
                      {error}
                    </p>
                  )}

                  {!players && !error && (
                    <p
                      role="status"
                      className="py-8 text-center text-sm text-muted"
                    >
                      Buscando jogadores…
                    </p>
                  )}

                  {players && (
                    <div
                      aria-busy={loading}
                      className="-mx-2 max-h-[min(22rem,45dvh)] min-h-0 space-y-3 overflow-y-auto px-2 py-1"
                      data-lenis-prevent
                    >
                      {[true, false].map((online) => {
                        const group = players.items.filter(
                          (person) => person.online === online,
                        );

                        return (
                          <details
                            key={String(online)}
                            open={online || !!query.trim()}
                            className="group"
                          >
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-2 text-xs font-medium text-muted [&::-webkit-details-marker]:hidden">
                              <span>
                                {online ? "Online" : "Offline"}
                                <span className="ml-1.5 tabular-nums">
                                  ({group.length})
                                </span>
                              </span>

                              <ChevronDown
                                className="size-4 -rotate-90 transition-transform group-open:rotate-0"
                                aria-hidden="true"
                              />
                            </summary>

                            {group.length === 0 ? (
                              <p className="py-5 text-center text-xs text-muted">
                                Nenhum jogador{" "}
                                {online ? "online" : "offline"}{" "}
                                encontrado.
                              </p>
                            ) : (
                              <ul className="space-y-0.5">
                                {group.map((person) => {
                                  const profile = {
                                    ...person,
                                    name: person.displayName,
                                  };

                                  return (
                                    <li
                                      key={person.userId}
                                      className="flex min-w-0 items-center gap-3 rounded-panel px-2 py-2 transition-colors hover:bg-contrast/5"
                                    >
                                      <ProfileLink
                                        profile={profile}
                                        onNavigate={() =>
                                          handleOpenChange(false)
                                        }
                                        className="flex min-w-0 flex-1 items-center gap-3"
                                      >
                                        <div className="relative shrink-0">
                                          <ProfileAvatar
                                            profile={profile}
                                            size="md"
                                          />

                                          {person.online && (
                                            <span
                                              aria-hidden="true"
                                              className="absolute right-0 bottom-0 size-2.5 rounded-full bg-green-500 ring-2 ring-surface"
                                            />
                                          )}
                                        </div>

                                        <span className="min-w-0">
                                          <span
                                            data-profile-name
                                            className="block truncate text-sm font-medium"
                                          >
                                            {person.displayName}
                                          </span>

                                          <span className="block truncate text-xs text-muted">
                                            @{person.username}
                                          </span>
                                        </span>
                                      </ProfileLink>

                                      <Button
                                        type="button"
                                        size="icon"
                                        variant={
                                          person.invited
                                            ? "ghost"
                                            : "secondary"
                                        }
                                        className="shrink-0"
                                        aria-label={
                                          person.invited
                                            ? `Convite enviado para ${person.username}`
                                            : `Convidar ${person.username}`
                                        }
                                        disabled={
                                          person.invited ||
                                          sending !== null
                                        }
                                        loading={
                                          sending === person.userId
                                        }
                                        onClick={() =>
                                          void invite(person.userId)
                                        }
                                      >
                                        {person.invited ? (
                                          <Check
                                            className="size-4 text-green-500"
                                            aria-hidden="true"
                                          />
                                        ) : (
                                          <UserPlus
                                            className="size-4"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </Button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </details>
                        );
                      })}

                      {players.hasMore && (
                        <p className="px-2 py-2 text-center text-xs text-muted">
                          Use a busca para encontrar mais jogadores.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="border-t border-contrast/6 pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => void copyInviteLink()}
                >
                  <Copy className="size-4" aria-hidden="true" />
                  Copiar link de convite
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
