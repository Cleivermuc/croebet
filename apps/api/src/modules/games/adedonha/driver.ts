import { adedonhaActionSchema, adedonhaViewSchema, type GameEngineAction, type GameView } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import {
  adedonhaRematchHistoryLimit, adedonhaStateSchema, applyAdedonha, canPlayAdedonha, createAdedonha, isAdedonhaDue, isAdedonhaBotDue, leaveAdedonha, projectAdedonha,
  type AdedonhaState,
} from "./engine.ts";

const stateOf = (raw: unknown) => raw as AdedonhaState;

export const adedonhaDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  deferredAutomaticMs: 200,
  concurrentActions: true,
  async prepareSetup(client, setup) {
    if (!setup.rematchSourceId) return setup;
    const { rows } = await client.query<{ letters: string[]; round: number }>(`
      with recursive recent as (
        select rematch_source_id, state, 1 as depth
        from game_matches where id=$1 and game_slug='adedonha' and status='finished'
        union all
        select parent.rematch_source_id, parent.state, recent.depth + 1
        from recent join game_matches parent on parent.id=recent.rematch_source_id
        where recent.depth < $2 and parent.game_slug='adedonha' and parent.status='finished'
      )
      select state->'letters' as letters, (state->>'round')::int as round from recent order by depth
    `, [setup.rematchSourceId, adedonhaRematchHistoryLimit]);
    return { ...setup, content: rows.map(row => row.letters.slice(0, row.round)) };
  },
  create: input => createAdedonha(input),
  parse: value => adedonhaStateSchema.parse(value),
  project: state => projectAdedonha(stateOf(state), null),
  projectFor: (state, seat) => projectAdedonha(stateOf(state), seat),
  authorize(raw, seat, action) {
    const move = adedonhaActionSchema.safeParse(action);
    return move.success && move.data.seat === seat && canPlayAdedonha(stateOf(raw), move.data);
  },
  apply: (raw, action) => applyAdedonha(stateOf(raw), action),
  automatic: raw => isAdedonhaDue(stateOf(raw)) ? { type: "adedonha-timeout" } : isAdedonhaBotDue(stateOf(raw)) ? { type: "adedonha-bot-step" } : null,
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
