import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  adedonhaActionSchema, adedonhaKey, adedonhaLetters, adedonhaMinPlayers, adedonhaOptionsSchema, adedonhaRoundSchema,
  adedonhaSeatSchema, adedonhaViewSchema, isAdedonhaAnswer,
  type AdedonhaAction, type AdedonhaView, type AdedonhaWord, type GameEngineAction,
} from "@croebet/shared";
import type { GameSetup } from "../../matches/driver.ts";
import { shuffled } from "../social/common.ts";
import { planAdedonhaBot } from "./bot.ts";

// K, W, X and Y stay out because few Portuguese words start with them.
const letters = [..."ABCDEFGHIJLMNOPQRSTUVZ"];
export const adedonhaTiming = { draw: 2_500, collect: 5_000, reveal: 2_000, summary: 12_000 } as const;
const specialLetters = 10;
export const adedonhaRematchHistoryLimit = 5;
export const adedonhaRecentLettersSchema = z.array(z.array(z.string().length(1))).max(adedonhaRematchHistoryLimit);

export function drawAdedonhaLetters(rounds: number, recent: string[][], pick = randomInt): string[] {
  if (!recent.length) return shuffled(letters).slice(0, rounds);

  // Positions in the history cost 5, 4, 3, 2 and 1 tickets, newest first.
  const weights = letters.map(letter => ({
    letter,
    tickets: recent.reduce((tickets, match, index) =>
      match.includes(letter) ? tickets - (adedonhaRematchHistoryLimit - index) : tickets, 16),
  }));
  return Array.from({ length: rounds }, () => {
    let ticket = pick(weights.reduce((sum, item) => sum + item.tickets, 0));
    const index = weights.findIndex(item => (ticket -= item.tickets) < 0);
    return weights.splice(index, 1)[0].letter;
  });
}

const integer = z.number().int();
const botEvent = z.object({ at: integer, seat: adedonhaSeatSchema }).strict();
const botMove = botEvent.extend({ category: integer.min(0), text: z.string() });

export const adedonhaStateSchema = z.object({
  options: adedonhaOptionsSchema,
  players: z.array(z.object({ name: z.string(), kind: z.enum(["human", "normal"]), bot: z.literal(true).optional(), score: integer.min(0) }).strict()).min(1).max(12),
  phase: adedonhaViewSchema.shape.phase,
  round: integer.positive(),
  letters: z.array(z.string().length(1)),
  deadline: integer.nullable(),
  duration: integer.min(0),
  answers: z.array(z.array(z.string())),
  botMoves: z.array(botMove).optional(),
  botStops: z.array(botEvent).optional(),
  done: z.array(adedonhaSeatSchema),
  stopper: adedonhaSeatSchema.nullable(),
  category: integer.min(0),
  words: z.array(z.object({ text: z.string(), authors: z.array(adedonhaSeatSchema).min(1) }).strict()),
  ballots: z.array(z.object({ seat: adedonhaSeatSchema, rejected: z.array(integer.min(0)), draft: z.boolean().optional() }).strict()),
  history: z.array(adedonhaRoundSchema),
  winners: z.array(adedonhaSeatSchema),
  log: z.array(z.string()),
}).strict();
export type AdedonhaState = z.infer<typeof adedonhaStateSchema>;

const active = (state: AdedonhaState) => state.players.flatMap((player, seat) => player.kind === "human" ? [seat] : []);
const playing = (state: AdedonhaState) => state.players.flatMap((player, seat) => player.kind === "human" || player.bot ? [seat] : []);
const letterOf = (state: AdedonhaState) => state.letters[state.round - 1];
const phase = (state: AdedonhaState, name: AdedonhaState["phase"], duration: number, now: number): AdedonhaState =>
  ({ ...state, phase: name, duration, deadline: duration ? now + duration : null });
const addLog = (state: AdedonhaState, message: string): AdedonhaState => ({ ...state, log: [...state.log, message] });
const names = (state: AdedonhaState, seats: number[]) =>
  new Intl.ListFormat("pt-BR").format(seats.map(seat => state.players[seat].name));

export function createAdedonha(input: GameSetup, now = Date.now()): AdedonhaState {
  const options = adedonhaOptionsSchema.parse(input.options);
  if (input.setup.length < adedonhaMinPlayers || input.setup.length > 12) throw Error("Quantidade de jogadores inválida.");
  const players = input.setup.map(({ name, kind }) => ({ name, kind, ...(kind === "normal" && { bot: true as const }), score: 0 }));
  return openRound({
    options: { ...options, ideas: [] }, players, phase: "draw", round: 1, letters: drawAdedonhaLetters(Number(options.rounds), adedonhaRecentLettersSchema.parse(input.content ?? [])),
    deadline: null, duration: 0, answers: [], done: [], stopper: null, category: 0, words: [], ballots: [],
    history: [], winners: [], log: ["Partida iniciada."],
  }, 1, now);
}

function openRound(state: AdedonhaState, round: number, now: number) {
  return phase({ ...state, round, botMoves: undefined, botStops: undefined, done: [], stopper: null, category: 0, words: [], ballots: [],
    answers: state.players.map(() => state.options.categories.map(() => "")) }, "draw", adedonhaTiming.draw, now);
}

/** Keeps the raw text of the person writing; validity is checked when the round closes. */
function write(state: AdedonhaState, seat: number, answers: string[]): AdedonhaState {
  const own = state.options.categories.map((_, index) => (answers[index] ?? "").trim());
  return { ...state, answers: state.answers.map((current, index) => index === seat ? own : current) };
}

function openCategory(state: AdedonhaState, category: number, now: number): AdedonhaState {
  const letter = letterOf(state);
  const groups = new Map<string, { text: string; authors: number[] }>();
  state.answers.forEach((own, seat) => {
    const text = own[category];
    if (!isAdedonhaAnswer(text, letter)) return;
    const word = groups.get(adedonhaKey(text));
    if (word) word.authors.push(seat);
    else groups.set(adedonhaKey(text), { text, authors: [seat] });
  });
  const next = phase({ ...state, category, words: shuffled([...groups.values()]), ballots: [], done: [] },
    "rate", Number(state.options.ratingSeconds) * 1_000, now);
  return pendingVoters(next).length ? next : closeCategory(next, now);
}

/** Someone whose own word is the only one in the category has nothing to judge. */
function pendingVoters(state: AdedonhaState) {
  return active(state).filter(seat => !state.ballots.some(ballot => ballot.seat === seat && !ballot.draft)
    && state.words.some(word => !word.authors.includes(seat)));
}

function judge(state: AdedonhaState): AdedonhaWord[] {
  return state.words.map((word, index) => {
    const votes = state.ballots.filter(ballot => !word.authors.includes(ballot.seat))
      .map(ballot => ({ seat: ballot.seat, rejected: ballot.rejected.includes(index) }));
    const against = votes.filter(vote => vote.rejected).length;
    const favor = votes.length - against;
    // Green votes must be the majority. A word nobody voted on stays, as nothing was marked against it.
    const valid = votes.length === 0 || favor > against;
    const eligible = active(state).filter(seat => !word.authors.includes(seat)).length;
    const alone = word.authors.length === 1;
    const special = valid && alone && adedonhaLetters(word.text) > specialLetters && favor > 0 && favor === eligible;
    return { ...word, votes, favor, against, valid, special, points: !valid ? 0 : !alone ? 5 : special ? 15 : 10 };
  });
}

function closeCategory(state: AdedonhaState, now: number): AdedonhaState {
  const letter = letterOf(state);
  const history = state.category === 0 ? [...state.history, { letter, categories: [] }] : [...state.history];
  const current = history[history.length - 1];
  history[history.length - 1] = { letter, categories: [...current.categories,
    { name: state.options.categories[state.category], words: judge(state) }] };
  return phase({ ...state, history }, "reveal", adedonhaTiming.reveal, now);
}

function roundScores(state: AdedonhaState) {
  const words = state.history.at(-1)?.categories.flatMap(category => category.words) ?? [];
  return state.players.map((_, seat) => words.reduce((total, word) => total + (word.authors.includes(seat) ? word.points : 0), 0));
}

function closeRound(state: AdedonhaState, now: number): AdedonhaState {
  const scores = roundScores(state);
  const best = Math.max(...scores), leaders = scores.flatMap((score, seat) => score === best ? [seat] : []);
  const next = addLog({ ...state, done: [], players: state.players.map((player, seat) => ({ ...player, score: player.score + scores[seat] })) },
    best === 0 ? `Ninguém pontuou na rodada ${state.round}.`
      : `${names(state, leaders)} ${leaders.length > 1 ? "fizeram" : "fez"} ${best} pontos na rodada ${state.round}.`);
  if (state.round < Number(state.options.rounds)) return phase(next, "summary", adedonhaTiming.summary, now);
  const seats = playing(next), top = Math.max(...seats.map(seat => next.players[seat].score));
  return addLog(phase({ ...next, winners: seats.filter(seat => next.players[seat].score === top) }, "over", 0, now), "Partida encerrada.");
}

function advance(state: AdedonhaState, now: number): AdedonhaState {
  switch (state.phase) {
    case "draw": {
      const next = phase(state, "answer", Number(state.options.answerSeconds) * 1_000, now);
      const bots = state.players.flatMap((player, seat) => player.bot
        ? [planAdedonhaBot(seat, state.options.categories, letterOf(state), now, next.deadline!, state.options.botStop === true)]
        : []);
      if (!bots.length) return next;
      return { ...next, botMoves: bots.flatMap(bot => bot.moves).sort((a, b) => a.at - b.at),
        botStops: bots.flatMap(bot => bot.stop ? [bot.stop] : []).sort((a, b) => a.at - b.at) };
    }
    case "answer": return phase(addLog(freezeBots(state, state.deadline!), `Letra ${letterOf(state)}: o tempo acabou.`), "collect", adedonhaTiming.collect, now);
    case "collect": return openCategory(state, 0, now);
    case "rate": return closeCategory(state, now);
    case "reveal": return state.category + 1 < state.options.categories.length ? openCategory(state, state.category + 1, now) : closeRound(state, now);
    case "summary": return openRound(state, state.round + 1, now);
    default: throw Error("ILLEGAL_ACTION");
  }
}

/** The deadline and the phase bind stale commands to the moment they were made for. */
export function canPlayAdedonha(state: AdedonhaState, action: AdedonhaAction, now = Date.now()) {
  if (state.players[action.seat]?.kind !== "human" || action.round !== state.round || state.deadline === null) return false;
  switch (action.type) {
    case "adedonha-answers":
      return action.answers.length <= state.options.categories.length &&
        (state.phase === "answer" || (state.phase === "collect" && now < state.deadline && !state.done.includes(action.seat)));
    case "adedonha-stop":
      return state.phase === "answer" && now < state.deadline && action.answers.length === state.options.categories.length &&
        action.answers.every(answer => isAdedonhaAnswer(answer, letterOf(state)));
    case "adedonha-rate":
      return state.phase === "rate" && action.category === state.category && now < state.deadline &&
        !state.ballots.some(ballot => ballot.seat === action.seat && !ballot.draft) &&
        action.rejected.every(index => !!state.words[index] && !state.words[index].authors.includes(action.seat));
    case "adedonha-ready":
      return state.phase === "summary" && !state.done.includes(action.seat);
  }
}

export function isAdedonhaDue(state: AdedonhaState, now = Date.now()) {
  return state.deadline !== null && now >= state.deadline;
}

function fillBotMove(state: AdedonhaState, move: z.infer<typeof botMove>) {
  const answers = [...state.answers[move.seat]];
  answers[move.category] = move.text;
  return write(state, move.seat, answers);
}

function freezeBots(state: AdedonhaState, at: number): AdedonhaState {
  const filled = (state.botMoves ?? []).filter(move => move.at <= at).reduce(fillBotMove, state);
  return { ...filled, botMoves: undefined, botStops: undefined };
}

function stopRound(state: AdedonhaState, seat: number, at: number, now = at): AdedonhaState {
  const next = addLog(freezeBots(state, at), `Letra ${letterOf(state)}: ${state.players[seat].name} deu Stop!`);
  return phase({ ...next, stopper: seat, done: [seat] }, "collect", adedonhaTiming.collect, now);
}

export function isAdedonhaBotDue(state: AdedonhaState, now = Date.now()) {
  return state.phase === "answer" && Math.min(state.botMoves?.[0]?.at ?? Infinity, state.botStops?.[0]?.at ?? Infinity) <= now;
}

export function applyAdedonha(state: AdedonhaState, action: GameEngineAction, now = Date.now()): AdedonhaState {
  if (action.type === "adedonha-timeout") {
    if (!isAdedonhaDue(state, now)) throw Error("ILLEGAL_ACTION");
    return advance(state, now);
  }
  if (action.type === "adedonha-bot-step") {
    if (!isAdedonhaBotDue(state, now)) throw Error("ILLEGAL_ACTION");
    const move = state.botMoves?.[0];
    const stop = state.botStops?.[0];
    if (stop && (!move || stop.at < move.at)) return stopRound(state, stop.seat, stop.at, now);
    if (!move) throw Error("ILLEGAL_ACTION");
    return { ...fillBotMove(state, move), botMoves: state.botMoves!.slice(1) };
  }
  const move = adedonhaActionSchema.parse(action);
  if (!canPlayAdedonha(state, move, now)) throw Error("ILLEGAL_ACTION");
  switch (move.type) {
    case "adedonha-answers": {
      const next = write(state, move.seat, move.answers);
      if (state.phase !== "collect" || !move.done) return next;
      const done = [...state.done, move.seat];
      return active(state).every(seat => done.includes(seat)) ? openCategory({ ...next, done }, 0, now) : { ...next, done };
    }
    case "adedonha-stop": return stopRound(write(state, move.seat, move.answers), move.seat, now);
    case "adedonha-rate": {
      // A draft keeps the marks of someone who lets the time run out before confirming.
      const ballot = { seat: move.seat, rejected: [...new Set(move.rejected)], ...(move.draft && { draft: true }) };
      const next = { ...state, ballots: [...state.ballots.filter(item => item.seat !== move.seat), ballot] };
      return move.draft || pendingVoters(next).length ? next : closeCategory(next, now);
    }
    case "adedonha-ready": {
      const done = [...state.done, move.seat];
      return active(state).every(seat => done.includes(seat)) ? openRound(state, state.round + 1, now) : { ...state, done };
    }
  }
}

/** No bot takes the seat. Below the minimum the match ends and the remaining seats share the pot. */
export function leaveAdedonha(state: AdedonhaState, seat: number, now = Date.now()): AdedonhaState {
  if (state.players[seat]?.kind !== "human" || state.phase === "over" || state.phase === "canceled") throw Error("ILLEGAL_ACTION");
  const next = addLog({ ...state,
    players: state.players.map((player, index) => index === seat ? { ...player, kind: "normal" as const } : player),
    ballots: state.ballots.filter(ballot => ballot.seat !== seat), done: state.done.filter(index => index !== seat),
  }, `${state.players[seat].name} saiu da partida.`);
  const seats = active(next);
  if (!seats.length || playing(next).length < adedonhaMinPlayers)
    return addLog(phase({ ...next, botMoves: undefined, botStops: undefined, winners: seats }, "canceled", 0, now), "Partida cancelada por falta de jogadores.");
  if (next.phase === "answer" || next.phase === "draw") return write(next, seat, []);
  if (next.phase === "rate" && !pendingVoters(next).length) return closeCategory(next, now);
  if (next.phase === "summary" && seats.every(index => next.done.includes(index))) return openRound(next, next.round + 1, now);
  if (next.phase === "collect" && seats.every(index => next.done.includes(index))) return openCategory(next, 0, now);
  return next;
}

export function projectAdedonha(state: AdedonhaState, viewer: number | null, now = Date.now()): AdedonhaView {
  const { options, history } = state;
  const writing = state.phase === "answer" || state.phase === "collect";
  const rating = state.phase === "rate", ended = state.phase === "over" || state.phase === "canceled";
  const letter = letterOf(state);
  const words = state.phase === "reveal" ? history.at(-1)!.categories.at(-1)!.words : [];
  const scores = state.phase === "summary" || state.phase === "over" ? roundScores(state) : null;
  const waiting = rating ? pendingVoters(state) : [];
  return {
    game: "adedonha", phase: state.phase, round: state.round, rounds: Number(options.rounds), letter,
    categories: options.categories, category: rating || state.phase === "reveal" ? state.category : null,
    players: state.players.map(({ name, kind, bot, score }, seat) => ({
      name, kind, ...(bot && { bot }), score, roundScore: scores?.[seat] ?? null,
      filled: writing ? state.answers[seat].filter(answer => isAdedonhaAnswer(answer, letter)).length : 0,
      // Others only learn who confirmed: an automatic "done" would reveal the author of the only word.
      done: rating ? state.ballots.some(ballot => ballot.seat === seat && !ballot.draft) ||
        (seat === viewer && kind === "human" && !waiting.includes(seat)) : state.done.includes(seat),
    })),
    timer: { deadline: state.deadline, duration: state.duration, serverNow: now },
    stopper: state.stopper,
    answers: writing && viewer !== null && state.players[viewer]?.kind === "human" ? state.answers[viewer] : null,
    words: rating ? state.words.map((word, index) => ({ text: word.text, own: viewer !== null && word.authors.includes(viewer),
      rejected: state.ballots.some(ballot => ballot.seat === viewer && ballot.rejected.includes(index)) })) : [],
    reveal: state.phase === "reveal" ? {
      words,
      blank: playing(state).filter(seat => !words.some(word => word.authors.includes(seat))),
    } : null,
    history: ended ? history : [],
    winners: state.winners, log: state.log,
  };
}
