"use client";

import { adedonhaViewSchema } from "@croebet/shared";
import type { GamePresentation } from "../game-module";
import { AdedonhaRules } from "./rules";
import { AdedonhaTable } from "./table";

export const presentation: GamePresentation = {
  managesLive: false,
  Table: AdedonhaTable,
  rules: options => <AdedonhaRules options={options} />,
  result: room => {
    const state = adedonhaViewSchema.parse(room.state);
    const canceled = state.phase === "canceled";
    const stayed = state.players.filter(player => player.kind === "human").length;
    return {
      round: state.round, scoreLabel: "pontos",
      ...(canceled && { message: room.potTotal > 0
        ? "Partida cancelada por falta de jogadores. Quem ficou dividiu o pote."
        : "Partida cancelada por falta de jogadores." }),
      players: state.players.map((player, seat) => ({ seat, name: player.name, score: player.score, winner: !canceled && state.winners.includes(seat),
        // A canceled match has no ranking: who stayed shares the first place and who left comes after.
        ...(canceled && { placement: player.kind === "human" ? 1 : stayed + 1 }) })),
    };
  },
};
