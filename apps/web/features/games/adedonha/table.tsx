"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Star } from "lucide-react";
import {
  adedonhaAnswerLength, adedonhaViewSchema, isAdedonhaAnswer, startsWithLetter, type AdedonhaAction, type AdedonhaView,
} from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { CroinIcon } from "@/components/shared/croin-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { bebasNeue } from "../codenames/typography";
import { GameActionBar } from "../game-action-bar";
import { GameControls } from "../game-controls";
import { tableViewerSeat, type GameTableProps } from "../game-module";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import { playerProfile } from "../player-name";
import { RevealCard, VoteCard } from "./word-card";

const format = new Intl.NumberFormat("pt-BR");
const list = new Intl.ListFormat("pt-BR");

/** The server owns the deadline; the browser only animates the time that is left. */
function useRemaining({ deadline, serverNow }: AdedonhaView["timer"], live: boolean) {
  const [sample, setSample] = useState({ serverNow, elapsed: 0 });
  useEffect(() => {
    if (!live || deadline === null || deadline <= serverNow) return;
    const start = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setSample({ serverNow, elapsed });
      if (serverNow + elapsed >= deadline) window.clearInterval(tick);
    }, 200);
    return () => window.clearInterval(tick);
  }, [live, deadline, serverNow]);
  return deadline === null ? 0 : Math.max(0, deadline - serverNow - (sample.serverNow === serverNow ? sample.elapsed : 0));
}

/** One command travels at a time. The latest answers wait here instead of being dropped. */
function useCommandQueue(busy: boolean, play: GameTableProps["play"]) {
  const waiting = useRef<AdedonhaAction | null>(null);
  const flush = useEffectEvent(() => {
    if (busy || !waiting.current) return;
    const next = waiting.current;
    waiting.current = null;
    void play(next);
  });
  useEffect(() => { flush(); }, [busy]);
  return (action: AdedonhaAction) => {
    if (!busy) return void play(action);
    // A draft typed right after Stop must not take the place of the Stop that is waiting.
    if (waiting.current?.type === "adedonha-stop" && action.type === "adedonha-answers" && !action.done) return;
    waiting.current = action;
  };
}

function AnswerForm({ state, seat, send, formId, onReady }: {
  state: AdedonhaView; seat: number; send: (action: AdedonhaAction) => void; formId: string; onReady: (missing: number) => void;
}) {
  const id = useId();
  const [answers, setAnswers] = useState(() => state.categories.map((_, index) => state.answers?.[index] ?? ""));
  const sent = useRef(JSON.stringify(answers));
  const letter = state.letter!;
  const collecting = state.phase === "collect";
  const missing = answers.filter(answer => !isAdedonhaAnswer(answer, letter)).length;
  const delivered = state.players[seat].done;

  const report = useEffectEvent(() => onReady(missing));
  useEffect(() => { report(); }, [missing]);

  // Everyone hands in what was already written as soon as the round stops.
  const deliver = useEffectEvent(() => { if (!delivered) send({ type: "adedonha-answers", seat, round: state.round, answers, done: true }); });
  useEffect(() => { if (collecting) deliver(); }, [collecting]);

  function save() {
    const current = JSON.stringify(answers);
    if (collecting || current === sent.current) return;
    sent.current = current;
    send({ type: "adedonha-answers", seat, round: state.round, answers });
  }
  // A short pause also saves the field being typed, so reloading the page keeps it.
  const autosave = useEffectEvent(save);
  useEffect(() => {
    const pause = window.setTimeout(() => autosave(), 800);
    return () => window.clearTimeout(pause);
  }, [answers]);
  function focusNext(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== "Enter" || missing === 0) return;
    event.preventDefault();
    const inputs = [...event.currentTarget.form!.querySelectorAll("input")];
    (inputs[index + 1] ?? inputs.find((_, item) => !isAdedonhaAnswer(answers[item], letter)))?.focus();
  }

  return <form id={formId} autoComplete="off" className="grid gap-x-4 gap-y-3 @xl:grid-cols-2 @4xl:grid-cols-3" onSubmit={event => {
    event.preventDefault();
    if (missing || collecting) return;
    sent.current = JSON.stringify(answers);
    send({ type: "adedonha-stop", seat, round: state.round, answers });
  }}>
    {state.categories.map((category, index) => {
      const value = answers[index], wrong = value.trim() !== "" && !startsWithLetter(value, letter);
      return <div key={category} className="grid content-start gap-1">
        <Field htmlFor={`${id}-${index}`} className="wrap-anywhere">{category}</Field>
        <Input id={`${id}-${index}`} value={value} maxLength={adedonhaAnswerLength} autoFocus={index === 0} autoCapitalize="words" spellCheck={false}
          enterKeyHint={index + 1 < state.categories.length ? "next" : "done"} disabled={collecting}
          aria-invalid={wrong || undefined} aria-describedby={`${id}-${index}-error`} onBlur={save} onKeyDown={event => focusNext(event, index)}
          onChange={event => setAnswers(current => current.map((answer, item) => item === index ? event.target.value : answer))} />
        <p id={`${id}-${index}-error`} aria-live="polite" className="min-h-5 text-xs text-destructive">{wrong && `Precisa começar com ${letter}.`}</p>
      </div>;
    })}
  </form>;
}

function Letter({ children, large = false }: { children: string; large?: boolean }) {
  return <span className={cn(bebasNeue.className, "grid shrink-0 place-items-center bg-brand leading-none text-white",
    large ? "size-48 rounded-4xl pt-4 text-[10rem] motion-safe:animate-codenames-reveal" : "size-14 rounded-2xl pt-1 text-5xl")}>{children}</span>;
}

const heading: Record<AdedonhaView["phase"], string> = {
  draw: "Nova letra", answer: "Valendo!", collect: "Stop!", rate: "", reveal: "", summary: "Placar da rodada", over: "Fim da partida", canceled: "Partida cancelada",
};

export function AdedonhaTable({ game, room, viewerId, busy, controls, exit, play, resultControl, replayControls, audio }: GameTableProps) {
  const state = adedonhaViewSchema.parse(room.state);
  const { participants } = room;
  const sectionRef = useRef<HTMLElement>(null);
  const formId = useId();
  const live = room.status === "playing" && !replayControls;
  const viewer = tableViewerSeat(room, viewerId);
  const seat = live && viewer !== undefined && state.players[viewer]?.kind === "human" ? viewer : undefined;
  const send = useCommandQueue(busy, play);
  const remaining = useRemaining(state.timer, live);
  const [missing, setMissing] = useState(state.categories.length);
  const voteKey = `${state.round}:${state.category}`;
  const [vote, setVote] = useState<{ key: string; rejected: number[] }>({ key: voteKey, rejected: [] });
  const rejected = vote.key === voteKey ? vote.rejected : state.words.flatMap((word, index) => word.rejected ? [index] : []);
  const [confirmed, setConfirmed] = useState("");

  const profile = (index: number) => playerProfile(participants, index, state.players[index].name);
  const writing = state.phase === "answer" || state.phase === "collect";
  const rating = state.phase === "rate";
  const ended = state.phase === "over" || state.phase === "canceled";
  const timed = state.phase === "answer" || rating || state.phase === "summary";
  const own = seat !== undefined ? state.players[seat] : undefined;
  const submitting = busy && confirmed === voteKey;
  const rate = (marks: number[], draft: boolean) => send({ type: "adedonha-rate", seat: seat!, round: state.round,
    category: state.category!, rejected: marks, ...(draft && { draft }) });
  function toggle(index: number) {
    const marks = rejected.includes(index) ? rejected.filter(item => item !== index) : [...rejected, index];
    setVote({ key: voteKey, rejected: marks });
    rate(marks, true);
  }
  const waiting = state.players.flatMap((player, index) => player.kind === "human" && !player.done ? [player.name || `Vaga ${index + 1}`] : []);
  const waitingFor = waiting.length > 3 ? `Aguardando ${waiting.length} jogadores` : `Aguardando ${list.format(waiting)}`;
  const title = state.category !== null ? state.categories[state.category] : heading[state.phase];
  const subtitle = state.category !== null ? `Categoria ${state.category + 1} de ${state.categories.length}`
    : `Rodada ${state.round} de ${state.rounds}`;
  const standings = state.players.map((player, index) => ({ player, index }))
    .sort((a, b) => (b.player.roundScore ?? 0) - (a.player.roundScore ?? 0));

  const detail = (index: number) => {
    const player = state.players[index];
    if (player.kind !== "human") return "Saiu da partida";
    if (writing) return `${player.filled} de ${state.categories.length}`;
    if (rating) return player.done ? "Avaliou" : "Avaliando";
    if (state.phase === "summary") return player.done ? "Pronto" : "Conferindo";
    return undefined;
  };
  const checked = (index: number) => writing ? state.players[index].filled === state.categories.length
    : (rating || state.phase === "summary") && state.players[index].done;

  const status = (() => {
    if (state.phase === "draw") return "Prepare-se";
    if (state.phase === "answer") return own ? missing === 0 ? "Tudo preenchido" : missing === 1 ? "Falta 1 categoria" : `Faltam ${missing} categorias` : "A mesa está escrevendo";
    if (state.phase === "collect") return state.stopper !== null ? `${state.players[state.stopper].name} deu Stop!` : "O tempo acabou";
    if (rating) return own && !own.done ? "Toque nas palavras que você reprova" : waitingFor;
    if (state.phase === "reveal") {
      const blank = state.reveal!.blank.map(index => state.players[index].name);
      if (!state.reveal!.words.length) return "Ninguém respondeu";
      return blank.length ? `${list.format(blank)} ${blank.length > 1 ? "deixaram" : "deixou"} vazia` : "Autores revelados";
    }
    if (state.phase === "summary") return own && !own.done ? "Pronto para a próxima letra?" : waitingFor;
    return "";
  })();

  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {room.potTotal > 0 && <Badge className="gap-1 tabular-nums"><CroinIcon />{format.format(room.potTotal)}<span className="sr-only"> Croins no pote</span></Badge>}
    <Badge variant="secondary">Rodada {state.round} de {state.rounds}</Badge>
    {room.development && <Badge>Dev</Badge>}</>;
  const headerControls = <GameControls audio={audio} exit={exit} developmentControls={controls} />;

  const players = <GamePlayersPanel header={<h2 className="px-2 pt-2 font-semibold">Jogadores</h2>}>
    {state.players.map((player, index) => <GamePlayerRow key={index} seat={index} compact inactive={player.kind !== "human"}
      profile={profile(index)} detail={detail(index)}
      avatarBadge={checked(index) && <span className="grid size-4 place-items-center rounded-full bg-tertiary text-tertiary-foreground"><Check className="size-3" aria-hidden="true" /></span>}
      summary={<span className="shrink-0 font-semibold tabular-nums" aria-label={`${player.score} pontos`}>{format.format(player.score)}</span>} />)}
  </GamePlayersPanel>;

  const words = "grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3";
  return <GameTableLayout aside={players} history={state.log.toReversed().map(message => ({ message }))}>
    <section ref={sectionRef} className="@container flex min-h-[calc(100dvh-var(--header-height)-1rem)] min-w-0 flex-col gap-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <MatchHeader identity={identity} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div>
      </MatchHeader>

      {state.phase === "draw" ? <div className="grid flex-1 place-content-center justify-items-center gap-4 text-center">
        <p className="text-muted">{subtitle}</p>
        <Letter large key={state.round}>{state.letter!}</Letter>
      </div> : <>
        <header className="flex min-w-0 items-center gap-3">
          {!ended && <Letter>{state.letter!}</Letter>}
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold wrap-anywhere">{title}</h2>
            <p className="text-sm text-muted">{subtitle}</p>
          </div>
          {timed && <p role="timer" aria-label="Tempo restante" className={cn("text-3xl font-semibold tabular-nums", remaining <= 10_000 && "text-brand")}>
            {Math.ceil(remaining / 1000)}s</p>}
        </header>
        {!ended && <progress aria-hidden="true" max={state.timer.duration} value={remaining}
          className="h-1 w-full shrink-0 appearance-none overflow-hidden rounded-full bg-contrast/6 [&::-webkit-progress-bar]:bg-contrast/10 [&::-webkit-progress-value]:bg-brand [&::-moz-progress-bar]:bg-brand" />}
      </>}

      {writing && (seat !== undefined
        ? <AnswerForm key={state.round} state={state} seat={seat} send={send} formId={formId} onReady={setMissing} />
        : <ul className="flex flex-wrap gap-2" aria-label="Categorias">{state.categories.map(category => <li key={category}><Badge variant="secondary">{category}</Badge></li>)}</ul>)}

      {rating && <ul className={words} aria-label="Palavras">{state.words.map((word, index) => <li key={index} className="min-w-0">
        <VoteCard text={word.text} own={word.own} rejected={rejected.includes(index)} disabled={!!own?.done || submitting}
          onToggle={own && !own.done && !submitting ? () => toggle(index) : undefined} />
      </li>)}</ul>}

      {state.reveal && <ul className={words} aria-label="Resultado da votação">{state.reveal.words.map((word, index) => <li key={index} className="min-w-0">
        <RevealCard word={word} index={index} authors={list.format(word.authors.map(author => state.players[author].name))} />
      </li>)}</ul>}

      {state.phase === "summary" && <ol aria-label="Placar da rodada" className="grid gap-2">{standings.map(({ player, index }) => <li key={index}>
        <Card className={cn("flex min-w-0 items-center gap-3 p-3", player.kind !== "human" && "opacity-50")}>
          <span className="w-6 shrink-0 text-xs text-muted tabular-nums">{1 + standings.filter(item => (item.player.roundScore ?? 0) > (player.roundScore ?? 0)).length}º</span>
          <ProfileAvatar profile={profile(index)} size="md" className="shrink-0" />
          <span className="min-w-0 flex-1 font-medium wrap-anywhere">{player.name}</span>
          <span className="shrink-0 text-right tabular-nums"><span className="block font-semibold">+{format.format(player.roundScore ?? 0)}</span>
            <span className="text-xs text-muted">{format.format(player.score)} no total</span></span>
        </Card>
      </li>)}</ol>}

      {ended && state.history.map((round, index) => <Card key={index} className="overflow-x-auto" data-lenis-prevent>
        <h3 className="mb-3 font-semibold">Rodada {index + 1}, letra {round.letter}</h3>
        <table className="w-full min-w-lg text-left text-sm">
          <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">Categoria</th>
            {state.players.map((player, item) => <th scope="col" key={item} className="px-2 py-2 font-medium wrap-anywhere">{player.name}</th>)}</tr></thead>
          <tbody>{round.categories.map(category => <tr key={category.name} className="border-t border-contrast/6 align-top">
            <th scope="row" className="py-2 pr-3 font-medium">{category.name}</th>
            {state.players.map((_, item) => {
              const word = category.words.find(entry => entry.authors.includes(item));
              return <td key={item} className="px-2 py-2 wrap-anywhere">{word ? <><span className={cn(!word.valid && "text-muted line-through")}>{word.text}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">{word.special && <Star className="size-3 fill-ranking-gold text-ranking-gold" aria-label="Palavra especial" />}{word.points} pontos</span></> : <span className="text-muted">Vazia</span>}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </Card>)}

      {replayControls ? <GameActionBar contained>{replayControls}</GameActionBar>
        : ended || room.status !== "playing" ? resultControl && <GameActionBar anchor={sectionRef}>{resultControl}</GameActionBar>
        : <GameActionBar anchor={sectionRef} inlineStatus status={status}>
          {state.phase === "answer" && own && <Button type="submit" form={formId} disabled={missing > 0} onPointerDown={event => event.preventDefault()}>Stop!</Button>}
          {rating && own && !own.done && <Button variant="tertiary" disabled={busy}
            onClick={() => { setConfirmed(voteKey); rate(rejected, false); }}>Avaliar</Button>}
          {state.phase === "summary" && own && !own.done && <Button variant="tertiary" disabled={busy}
            onClick={() => send({ type: "adedonha-ready", seat: seat!, round: state.round })}>Estou pronto</Button>}
        </GameActionBar>}
    </section>
  </GameTableLayout>;
}
