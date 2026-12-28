import { test } from "node:test";
import assert from "node:assert/strict";
import { adedonhaDefaultCategories, adedonhaOptionsSchema, adedonhaViewSchema, createMatchSchema, gameDefinitions, gameOptionsForPlayers, maxGamePlayers } from "@croebet/shared";
import { gameDriver } from "../dist/modules/games/registry.js";
import { applyAdedonha, canPlayAdedonha, createAdedonha, drawAdedonhaLetters, leaveAdedonha, projectAdedonha } from "../dist/modules/games/adedonha/engine.js";

const names = ["Ana", "Beto", "Caio", "Duda", "Edu"];
const categories = ["Nome", "Animal", "Lugar", "Comida"];
let now;
function start(players = 3, options = {}) {
  now = 1_000;
  const state = createAdedonha({ setup: names.slice(0, players).map(name => ({ name, kind: "human" })),
    options: { mode: "adedonha", rounds: "1", categories, ...options } }, now);
  state.letters = state.letters.map((_, index) => "PMC"[index]);
  return state;
}
const next = state => { now = state.deadline; return applyAdedonha(state, { type: "adedonha-timeout" }, now); };
const act = (state, action) => applyAdedonha(state, { round: state.round, ...action }, now);
const write = (state, seat, answers, done) => act(state, { type: "adedonha-answers", seat, answers, ...(done && { done }) });
const rate = (state, seat, ...texts) => act(state, { type: "adedonha-rate", seat, category: state.category,
  rejected: texts.map(text => state.words.findIndex(word => word.text === text)) });
/** Opens the vote of the first category with one answer per seat. */
function vote(answers, options) {
  let state = next(start(answers.length, options));
  answers.forEach((answer, seat) => { state = write(state, seat, [answer]); });
  state = next(next(state));
  assert.equal(state.phase, "rate");
  return state;
}
const word = (state, text) => state.history.at(-1).categories.at(-1).words.find(item => item.text === text);

test("Adedonha registra limites e categorias padrão e recusa configurações inválidas", () => {
  const definition = gameDefinitions.adedonha, base = { requestId: crypto.randomUUID(), game: "adedonha", options: { mode: "adedonha" }, capacity: 3 };
  assert.deepEqual(adedonhaOptionsSchema.parse({ mode: "adedonha" }).categories, adedonhaDefaultCategories);
  assert.equal(createMatchSchema.safeParse({ ...base, entryAmount: 5 }).success, true);
  assert.equal(createMatchSchema.safeParse({ ...base, capacity: 2 }).success, false);
  assert.equal(createMatchSchema.safeParse({ ...base, bots: 1 }).success, false);
  for (const options of [{ rounds: "11" }, { answerSeconds: "20" }, { ratingSeconds: "95" }, { categories: ["Nome", "Animal", "Lugar"] }, { categories: ["Nome", "nome", "Lugar", "Comida"] }])
    assert.equal(createMatchSchema.safeParse({ ...base, options: { mode: "adedonha", ...options } }).success, false);
  assert.equal(maxGamePlayers(definition, { mode: "adedonha" }), 12);
  assert.deepEqual(gameOptionsForPlayers(definition, { mode: "adedonha", rounds: "7" }, 8).rounds, "7");
});

test("revanche dá menos bilhetes às letras recentes sem impedir que saiam", () => {
  const recent = [["A", "B"], ["A"], ["A"], ["A"], ["A", "C"]];
  const totals = [];
  const drawn = drawAdedonhaLetters(4, recent, total => { totals.push(total); return 0; });
  assert.deepEqual(drawn, ["A", "B", "C", "D"]);
  assert.deepEqual(totals, [331, 330, 319, 304]);
});

test("sugestões recusam repetidas, respeitam o limite e só entram quando o host aceita", () => {
  const { ideas } = gameDefinitions.adedonha, options = { mode: "adedonha" };
  assert.equal(ideas.add(options, "ANIMAL", "Beto"), null);
  let next = ideas.add(options, "Profissão", "Beto");
  assert.deepEqual(ideas.read(next), [{ name: "Profissão", by: "Beto" }]);
  assert.equal(ideas.add(next, "profissao", "Caio"), null);
  assert.equal(next.categories.includes("Profissão"), false);
  const accepted = ideas.accept(next, "Profissão");
  assert.equal(accepted.categories.at(-1), "Profissão");
  assert.equal(ideas.full(accepted), false);
  assert.equal(ideas.full({ ...accepted, categories: Array.from({ length: 12 }, (_, index) => `Cat ${index}`) }), true);
  assert.deepEqual(accepted.ideas, []);
  assert.deepEqual(ideas.dismiss(next, "Profissão").ideas, []);
  for (let index = 0; index < 11; index++) next = ideas.add(next, `Ideia ${index}`, "Caio");
  assert.equal(ideas.add(next, "Mais uma", "Caio"), null);
});

test("Stop exige todas as categorias com a letra certa", () => {
  const state = next(start());
  const full = ["Paula", "pato", "Paris", "Pão"];
  const stop = answers => canPlayAdedonha(state, { type: "adedonha-stop", seat: 1, round: 1, answers }, now);
  assert.equal(stop(["Paula", "Pato", "Paris", ""]), false);
  assert.equal(stop(["Paula", "Pato", "Paris"]), false);
  assert.equal(stop(["Paula", "Cadeira", "Paris", "Pão"]), false);
  assert.equal(stop(["Paula", "P", "Paris", "Pão"]), false);
  assert.equal(stop(full), true);
  const stopped = act(state, { type: "adedonha-stop", seat: 1, answers: full });
  assert.equal(stopped.phase, "collect");
  assert.equal(stopped.stopper, 1);
  assert.throws(() => act(stopped, { type: "adedonha-stop", seat: 0, answers: full }), /ILLEGAL_ACTION/);
});

test("ao parar, vale o que cada um já escreveu e a votação abre quando todos entregam", () => {
  let state = write(next(start()), 0, ["Pedro"]);
  state = act(state, { type: "adedonha-stop", seat: 1, answers: ["Paula", "Pato", "Paris", "Pão"] });
  state = write(state, 0, ["Pedro", "Por"], true);
  assert.equal(state.phase, "collect");
  assert.throws(() => write(state, 0, ["Priscila"], true), /ILLEGAL_ACTION/);
  state = write(state, 2, ["Cadeira"], true);
  assert.equal(state.phase, "rate");
  assert.deepEqual(state.words.map(item => item.text).sort(), ["Paula", "Pedro"]);
});

test("palavras iguais se juntam sem acento nem caixa e valem 5", () => {
  let state = vote(["São", "Sao", "Sol"].map(text => text.replace("S", "P")));
  assert.equal(state.words.length, 2);
  state = rate(rate(state, 0), 1);
  state = rate(state, 2);
  assert.equal(state.phase, "reveal");
  assert.equal(state.history[0].categories[0].words.find(item => item.authors.length === 2).points, 5);
  assert.equal(word(state, "Pol").points, 10);
});

test("maioria reprova; empate zera a palavra", () => {
  let state = vote(["Pedra", "Paula", "Pedro"]);
  state = rate(rate(rate(state, 2), 0), 1, "Pedra");
  assert.deepEqual([word(state, "Pedra").favor, word(state, "Pedra").against, word(state, "Pedra").points], [1, 1, 0]);
  const view = adedonhaViewSchema.parse(projectAdedonha(state, null));
  assert.deepEqual(view.reveal.words.find(item => item.text === "Pedra").votes, [
    { seat: 2, rejected: false }, { seat: 1, rejected: true },
  ]);
  state = vote(["Pedra", "Paula", "Pedro"]);
  state = rate(rate(rate(state, 0), 1, "Pedra"), 2, "Pedra");
  assert.equal(word(state, "Pedra").points, 0);
  state = vote(["Pedra", "Paula", "Pedro", "Pietra", "Priscila"]);
  state = rate(rate(rate(rate(rate(state, 0), 1, "Pedra"), 2, "Pedra"), 3), 4);
  assert.deepEqual([word(state, "Pedra").favor, word(state, "Pedra").against, word(state, "Pedra").valid], [2, 2, false]);
});

test("especial de 15 exige palavra única, mais de 10 letras e aprovação de todos", () => {
  const long = "Pão de queijo";
  let state = rate(rate(rate(vote([long, "Paula", "Pedro"]), 0), 1), 2);
  assert.deepEqual([word(state, long).special, word(state, long).points], [true, 15]);
  state = rate(rate(rate(vote([long, "Paula", "Pedro"]), 0), 1, long), 2);
  assert.deepEqual([word(state, long).special, word(state, long).points], [false, 0]);
  state = next(rate(rate(vote([long, "Paula", "Pedro"]), 0), 1));
  assert.deepEqual([word(state, long).favor, word(state, long).points], [1, 10]);
  state = rate(rate(rate(vote(["Pernambuco", "Paula", "Pedro"]), 0), 1), 2);
  assert.equal(word(state, "Pernambuco").points, 10);
  state = rate(vote([long, long, "Pedro"]), 2);
  state = rate(rate(state, 0), 1);
  assert.equal(word(state, long).points, 5);
});

test("ninguém vota na própria palavra nem duas vezes", () => {
  const state = vote(["Pedra", "Paula", "Pedro"]);
  assert.throws(() => rate(state, 0, "Pedra"), /ILLEGAL_ACTION/);
  assert.throws(() => rate(rate(state, 0), 0), /ILLEGAL_ACTION/);
  const stale = { type: "adedonha-rate", seat: 1, round: 1, category: 1, rejected: [] };
  assert.equal(canPlayAdedonha(state, stale, now), false);
});

test("projeções escondem respostas, autoria, votos e pontos até a hora certa", () => {
  let state = write(next(start()), 0, ["Segredo"]);
  assert.equal(JSON.stringify(projectAdedonha(state, 1)).includes("Segredo"), false);
  assert.equal(JSON.stringify(projectAdedonha(state, null)).includes("Segredo"), false);
  assert.equal(projectAdedonha(state, 0).answers[0], "Segredo");
  state = rate(vote(["Pedra", "Paula", "Pedro"]), 0, "Paula");
  for (const viewer of [1, null]) {
    const view = adedonhaViewSchema.parse(projectAdedonha(state, viewer));
    assert.deepEqual(view.words.filter(item => item.own).map(item => item.text), viewer === 1 ? ["Paula"] : []);
    assert.equal(JSON.stringify(view.words).includes("authors"), false);
    assert.equal(view.reveal, null);
    assert.deepEqual(view.history, []);
    assert.ok(view.words.every(item => !item.rejected));
  }
  state = rate(rate(state, 1), 2);
  const view = projectAdedonha(state, null);
  assert.equal(view.phase, "reveal");
  assert.deepEqual(view.reveal.words.map(word => word.points).sort((a, b) => a - b), [0, 10, 10]);
  assert.ok(view.players.every(player => player.score === 0 && player.roundScore === null));
});

test("depois da votação a mesa espera 2 segundos e o placar muda só no fim da rodada", () => {
  let state = vote(["Pedra", "Paula", "Pedro"], { rounds: "2" });
  state = rate(rate(rate(state, 0), 1), 2);
  assert.equal(state.deadline - now, 2_000);
  assert.throws(() => applyAdedonha(state, { type: "adedonha-timeout" }, state.deadline - 1), /ILLEGAL_ACTION/);
  for (let index = 1; index < categories.length; index++) { state = next(state); assert.deepEqual([state.phase, state.category], ["reveal", index]); }
  state = next(state);
  assert.equal(state.phase, "summary");
  assert.deepEqual(state.players.map(player => player.score), [10, 10, 10]);
  for (const seat of [0, 1, 2]) state = act(state, { type: "adedonha-ready", seat });
  assert.deepEqual([state.phase, state.round], ["draw", 2]);
});

test("empate na maior pontuação divide a vitória", () => {
  let state = rate(rate(rate(vote(["Pedra", "Paula", "Paula"]), 0), 1), 2);
  while (state.phase === "reveal") state = next(state);
  assert.equal(state.phase, "over");
  assert.deepEqual(state.winners, [0]);
  state = rate(rate(rate(vote(["Pedra", "Paula", ""]), 0), 1), 2);
  while (state.phase === "reveal") state = next(state);
  assert.deepEqual(state.winners, [0, 1]);
  assert.equal(projectAdedonha(state, null).history[0].categories[0].words[0].points, 10);
});

test("quem sai para de responder e votar; abaixo de três a partida é cancelada", () => {
  let state = leaveAdedonha(vote(["Pedra", "Paula", "Pedro", "Pietra"]), 3, now);
  assert.equal(state.phase, "rate");
  assert.throws(() => rate(state, 3), /ILLEGAL_ACTION/);
  state = rate(rate(rate(state, 0), 1), 2);
  assert.equal(state.phase, "reveal");
  const canceled = leaveAdedonha(state, 1, now);
  assert.equal(canceled.phase, "canceled");
  const driver = gameDriver("adedonha");
  assert.equal(driver.finished(canceled), true);
  assert.deepEqual(driver.outcome(canceled), { winners: [0, 2], humanSeats: [0, 2] });
  assert.equal(driver.summarize(driver.project(canceled)).some(player => player.winner), false);
  assert.equal(driver.automatic(canceled), null);
});

test("quem saiu não vence mesmo com a maior pontuação", () => {
  let state = rate(rate(rate(rate(vote(["Pão de queijo", "Paula", "Paula", "Pedro"]), 0), 1), 2), 3);
  state = leaveAdedonha(state, 0, now);
  while (state.phase === "reveal") state = next(state);
  assert.deepEqual(state.winners, [3]);
  assert.equal(state.players[0].score, 15);
});

test("marcação sem confirmar vale quando o tempo acaba", () => {
  let state = vote(["Pedra", "Paula", "Pedro"]);
  const rejected = [state.words.findIndex(item => item.text === "Pedra")];
  state = act(state, { type: "adedonha-rate", seat: 1, category: 0, rejected, draft: true });
  assert.equal(projectAdedonha(state, 1).words[rejected[0]].rejected, true);
  assert.equal(projectAdedonha(state, 2).words[rejected[0]].rejected, false);
  assert.equal(projectAdedonha(state, 2).players[1].done, false);
  state = next(state);
  assert.equal(word(state, "Pedra").points, 0);
  assert.deepEqual(word(state, "Pedra").votes, [{ seat: 1, rejected: true }]);
});

test("quem não tem o que avaliar não denuncia a própria palavra", () => {
  const state = vote(["Pedra", "", ""]);
  assert.equal(projectAdedonha(state, 1).players[0].done, false);
  assert.equal(projectAdedonha(state, 0).players[0].done, true);
});

test("bots preenchem uma categoria por vez, mantêm respostas privadas e param no Stop humano", () => {
  const initial = createAdedonha({
    setup: [{ name: "Ana", kind: "human" }, { name: "Bot 1", kind: "normal" }, { name: "Bot 2", kind: "normal" }],
    options: { mode: "adedonha", rounds: "1", categories: ["Nome", "Animal", "Lugar", "Instrumento musical"] },
  }, 1_000);
  initial.letters = ["P"];
  let state = next(initial);
  assert.equal(state.botMoves.length, 6);
  assert.deepEqual(state.botStops, []);
  assert.equal(state.botMoves.some(move => move.category === 3), false);
  const first = state.botMoves[0];
  assert.throws(() => applyAdedonha(state, { type: "adedonha-bot-step" }, first.at - 1), /ILLEGAL_ACTION/);
  state = applyAdedonha(state, { type: "adedonha-bot-step" }, first.at);
  assert.equal(projectAdedonha(state, 0).players[first.seat].filled, 1);
  assert.equal(projectAdedonha(state, first.seat).answers, null);
  assert.equal(JSON.stringify(projectAdedonha(state, null)).includes(first.text), false);
  const stopped = applyAdedonha(state, { type: "adedonha-stop", round: 1, seat: 0,
    answers: ["Pedro", "Pato", "Paris", "Piano"] }, first.at);
  assert.equal(stopped.stopper, 0);
  assert.equal(stopped.botMoves, undefined);
  assert.throws(() => applyAdedonha(stopped, { type: "adedonha-bot-step" }, first.at + 60_000), /ILLEGAL_ACTION/);
});

test("Stop agendado do bot usa a etapa de entrega e preserva o rascunho humano", () => {
  let state = write(next(start()), 0, ["Pedro"]);
  state = { ...state, players: state.players.map((player, seat) => seat === 1 ? { ...player, kind: "normal", bot: true } : player),
    answers: [state.answers[0], ["Paula", "Pato", "Paris", "Pão"], []], botStops: [{ seat: 1, at: now + 3_000 }] };
  state = applyAdedonha(state, { type: "adedonha-bot-step" }, now + 3_000);
  assert.equal(state.phase, "collect");
  assert.equal(state.stopper, 1);
  assert.deepEqual(state.answers[0], ["Pedro", "", "", ""]);
  assert.equal(state.botStops, undefined);
});
