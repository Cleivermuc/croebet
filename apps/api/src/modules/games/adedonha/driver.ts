import { adedonhaActionSchema, adedonhaViewSchema, type GameEngineAction, type GameView } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import {
  adedonhaStateSchema, applyAdedonha, canPlayAdedonha, createAdedonha, isAdedonhaDue, leaveAdedonha, projectAdedonha,
  type AdedonhaState,
} from "./engine.ts";

const stateOf = (raw: unknown) => raw as AdedonhaState;

export const adedonhaDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  deferredAutomaticMs: 200,
  concurrentActions: true,
  create: input => createAdedonha(input),
  parse: value => adedonhaStateSchema.parse(value),
  project: state => projectAdedonha(stateOf(state), null),
  projectFor: (state, seat) => projectAdedonha(stateOf(state), seat),
  authorize(raw, seat, action) {
    const move = adedonhaActionSchema.safeParse(action);
    return move.success && move.data.seat === seat && canPlayAdedonha(stateOf(raw), move.data);
  },
  apply: (raw, action) => applyAdedonha(stateOf(raw), action),
  automatic: raw => isAdedonhaDue(stateOf(raw)) ? { type: "adedonha-timeout" } : null,
  // Drafts of answers and votes stay out of the replay.
  transient: action => action.type === "adedonha-answers" || (action.type === "adedonha-rate" && !!action.draft),
  decision: () => null,
  finished: raw => stateOf(raw).phase === "over" || stateOf(raw).phase === "canceled",
  human: (raw, seat) => stateOf(raw).players[seat]?.kind === "human",
  replace: (raw, seat) => leaveAdedonha(stateOf(raw), seat),
  eventAction: () => ({ type: "step" }),
  outcome: raw => ({ winners: stateOf(raw).winners,
    humanSeats: stateOf(raw).players.flatMap((player, seat) => player.kind === "human" ? [seat] : []) }),
  summarize(raw) {
    const view = adedonhaViewSchema.parse(raw);
    return view.players.map((player, seat) => ({ name: player.name, score: player.score, bot: player.kind !== "human",
      winner: view.phase === "over" && view.winners.includes(seat) }));
  },
};
