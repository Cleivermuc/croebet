import { cachetaLabel, wildFaces, type CachetaView } from "@croebet/shared";
import { ProfileLink } from "@/features/profile/profile-link";
import type { GameHistoryEntry } from "../game-history";
import { playerProfile } from "../player-name";
import { Face } from "./card";

const cardsByLabel = new Map(Array.from({ length: 52 }, (_, id) => [cachetaLabel(id), id]));

function renderCard(id: number, wild = false) {
  return <span className="relative block h-full w-full"><Face id={id} wild={wild} /></span>;
}

export function cachetaHistory(
  { players, log, options, vira }: Pick<CachetaView, "players" | "log" | "options" | "vira">,
  participants: Parameters<typeof playerProfile>[0],
): GameHistoryEntry[] {
  const seats = players.map(({ name }, seat) => ({ name, seat }))
    .sort((a, b) => b.name.length - a.name.length);

  // Cacheta logs arrive newest first; walk chronologically to track each round's vira/wilds.
  let roundVira: number | undefined = vira;
  let wilds = wildFaces(vira, options);

  return log.toReversed().map((message): GameHistoryEntry => {
    const deal = message.match(/^(Rodada \d+) · Vira (\S+) · (.+)$/);
    if (deal) {
      const id = cardsByLabel.get(deal[2]);
      if (id !== undefined) {
        roundVira = id;
        wilds = wildFaces(id, options);
        return { message: `${deal[1]} · Vira · ${deal[3]}`, card: renderCard(id) };
      }
      return { message };
    }

    const timeout = message.match(/^Tempo esgotado para (.+)\. Ação automática\.$/);
    if (timeout) {
      const actor = seats.find(({ name }) => name === timeout[1]);
      if (actor) {
        const player = playerProfile(participants, actor.seat, actor.name);
        return { message, player };
      }
      return { message };
    }

    const actor = seats.find(({ name }) => message.startsWith(`${name} `));
    if (!actor) return { message };

    const player = playerProfile(participants, actor.seat, actor.name);
    const rest = message.slice(actor.name.length);
    const displayMessage = `${player.name}${rest}`;

    const drop = rest.match(/^ descartou (\S+)\.$/);
    if (drop) {
      const id = cardsByLabel.get(drop[1]);
      if (id !== undefined) {
        return { message: `${player.name} descartou`, player, card: renderCard(id, wilds.includes(id)) };
      }
    }

    const take = rest.match(/^ pegou (\S+) do descarte\.$/);
    if (take) {
      const id = cardsByLabel.get(take[1]);
      if (id !== undefined) {
        return { message: `${player.name} pegou do descarte`, player, card: renderCard(id, wilds.includes(id)) };
      }
    }

    if (rest === " comprou a vira." && roundVira !== undefined) {
      return { message: `${player.name} comprou a vira`, player, card: renderCard(roundVira) };
    }

    const win = rest.match(/^ bateu com (9|10) · (.+)$/);
    if (win) {
      const rawGroups = win[2].split(" / ").map(group => group.split(" ").map(label => cardsByLabel.get(label)));
      if (rawGroups.every(group => group.length > 0 && group.every(id => id !== undefined))) {
        const groups = rawGroups as number[][];
        return {
          player,
          message: (
            <div className="grid gap-1.5">
              <div><ProfileLink profile={player}>{player.name}</ProfileLink> bateu com {win[1]}</div>
              <div className="flex flex-wrap gap-1.5">
                {groups.map((group, groupIndex) => (
                  <div key={groupIndex} className="flex gap-0.5" aria-label={group.map(id => cachetaLabel(id)).join(" ")}>
                    {group.map((id, cardIndex) => (
                      <span key={`${groupIndex}-${cardIndex}-${id}`} className="relative block h-8 w-5 shrink-0 overflow-hidden rounded-sm">
                        <Face id={id} wild={wilds.includes(id)} />
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ),
        };
      }
    }

    return { message: displayMessage, player };
  }).reverse();
}
