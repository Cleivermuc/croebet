"use client";

import { useMemo } from "react";
import { loveViewSchema, loveActionSchema, getGameDefinition, gameSettingLabels } from "@croebet/shared";
import type { GamePresentation, GameTableProps } from "../game-module";
import { tableViewerSeat } from "../game-module";
import { Badge } from "@/components/ui/badge";
import { CancellationNotice } from "../match-cancellation";
import { GameControls } from "../game-controls";
import { LoveTable } from "./love-table";

function Table({ game, room, controls, exit, viewerId, busy, play, onAnimating, replayControls, resultControl, replayDelay, tableMotion, audio }: GameTableProps) {
  const state = useMemo(() => loveViewSchema.parse(room.state), [room.state]);
  const labels = gameSettingLabels(getGameDefinition(room.game)!, room.options);
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {labels.map(label => <Badge key={label} variant="secondary">{label}</Badge>)}
    {room.development && <Badge>Dev</Badge>}
    {room.casual && <Badge>Casual</Badge>}
  </>;
  return <LoveTable abandoned={room.status === "abandoned"} key={room.code} version={room.version} isReplay={!!replayControls}
    motion={{ timeScale: replayDelay ? 1000 / replayDelay : undefined, ...tableMotion }}
    replayControls={replayControls} resultControl={resultControl} notice={<CancellationNotice match={room} />}
    header={{ identity, controls: <GameControls audio={audio} developmentControls={controls} exit={exit} /> }}
    state={room.status === "playing" ? state : { ...state, legalActions: [] }} busy={busy} onAnimating={onAnimating}
    play={action => play(loveActionSchema.parse(action))} participants={room.participants}
    viewerSeat={tableViewerSeat(room, viewerId)} />;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table,
  result: room => {
    const state = loveViewSchema.parse(room.state);
    return {
      round: state.round, scoreLabel: "fichas",
      players: state.players.map((player, seat) => ({ seat, name: player.name, score: player.tokens, winner: state.winners.includes(seat) })),
    };
  },
};
