import { z } from "zod";

const integer = z.number().int().safe();
export const adedonhaSeatSchema = integer.min(0).max(11);
const steps = (from: number, to: number, step: number) =>
  Array.from({ length: (to - from) / step + 1 }, (_, index) => String(from + index * step)) as [string, ...string[]];

export const adedonhaRounds = steps(1, 10, 1);
export const adedonhaAnswerSeconds = steps(30, 180, 15);
export const adedonhaRatingSeconds = steps(15, 90, 15);
export const adedonhaDefaultCategories = ["Nome", "Animal", "Lugar", "Comida", "Objeto", "Filme ou série"];
export const adedonhaCategoryLimits = { min: 4, max: 12, length: 24, ideas: 12 } as const;
export const adedonhaAnswerLength = 40;
export const adedonhaMinPlayers = 3;

/** Compares words without case, accents, spaces or punctuation. */
export const adedonhaKey = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const adedonhaLetters = (value: string) => adedonhaKey(value).replace(/[0-9]/g, "").length;
export const startsWithLetter = (value: string, letter: string) => adedonhaKey(value).startsWith(letter.toLowerCase());
export const isAdedonhaAnswer = (value: string, letter: string) => startsWithLetter(value, letter) && adedonhaLetters(value) > 1;

export const adedonhaCategorySchema = z.string().trim().min(1, "Informe o nome da categoria.").max(adedonhaCategoryLimits.length)
  .regex(/^[^\u0000-\u001f\u007f]+$/u, "Categoria inválida.").refine(value => adedonhaKey(value).length > 0, "Categoria inválida.");
const unique = (items: string[]) => new Set(items.map(adedonhaKey)).size === items.length;
export const adedonhaOptionsSchema = z.object({
  mode: z.literal("adedonha"),
  rounds: z.enum(adedonhaRounds).default("3"),
  answerSeconds: z.enum(adedonhaAnswerSeconds).default("60"),
  ratingSeconds: z.enum(adedonhaRatingSeconds).default("30"),
  categories: z.array(adedonhaCategorySchema).min(adedonhaCategoryLimits.min, `Deixe pelo menos ${adedonhaCategoryLimits.min} categorias.`)
    .max(adedonhaCategoryLimits.max).refine(unique, "Cada categoria deve ser única.").default(adedonhaDefaultCategories),
  /** Categories proposed by people in the lobby. The host accepts or removes them. */
  botStop: z.boolean().optional(),
  ideas: z.array(z.object({ name: adedonhaCategorySchema, by: z.string() }).strict()).max(adedonhaCategoryLimits.ideas).default([]),
}).strict();

const answers = z.array(z.string().max(adedonhaAnswerLength)).max(adedonhaCategoryLimits.max);
const turn = { seat: adedonhaSeatSchema, round: integer.positive() };
export const adedonhaActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("adedonha-answers"), ...turn, answers, done: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("adedonha-stop"), ...turn, answers }).strict(),
  z.object({ type: z.literal("adedonha-rate"), ...turn, category: integer.min(0), rejected: z.array(integer.min(0).max(11)).max(12), draft: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("adedonha-ready"), ...turn }).strict(),
]);

/** Public outcome of a word after the category closes. */
export const adedonhaWordSchema = z.object({
  text: z.string(), authors: z.array(adedonhaSeatSchema).min(1),
  favor: integer.min(0), against: integer.min(0), valid: z.boolean(), special: z.boolean(),
  votes: z.array(z.object({ seat: adedonhaSeatSchema, rejected: z.boolean() }).strict()).max(12).optional(),
  points: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15)]),
}).strict();
export const adedonhaRoundSchema = z.object({
  letter: z.string().length(1),
  categories: z.array(z.object({ name: z.string(), words: z.array(adedonhaWordSchema) }).strict()),
}).strict();

export const adedonhaViewSchema = z.object({
  game: z.literal("adedonha"),
  phase: z.enum(["draw", "answer", "collect", "rate", "reveal", "summary", "over", "canceled"]),
  round: integer.positive(), rounds: integer.positive(), letter: z.string().length(1).nullable(),
  categories: z.array(z.string()), category: integer.min(0).nullable(),
  players: z.array(z.object({
    name: z.string(), kind: z.enum(["human", "normal"]), bot: z.literal(true).optional(), score: integer.min(0),
    roundScore: integer.min(0).nullable(), filled: integer.min(0), done: z.boolean(),
  }).strict()).min(1).max(12),
  timer: z.object({ deadline: integer.nullable(), duration: integer.min(0), serverNow: integer }).strict(),
  stopper: adedonhaSeatSchema.nullable(),
  /** Only the viewer receives their own answers and which words are theirs. */
  answers: z.array(z.string()).nullable(),
  words: z.array(z.object({ text: z.string(), own: z.boolean(), rejected: z.boolean() }).strict()),
  reveal: z.object({
    words: z.array(adedonhaWordSchema.partial({ points: true })), blank: z.array(adedonhaSeatSchema),
  }).strict().nullable(),
  history: z.array(adedonhaRoundSchema),
  winners: z.array(adedonhaSeatSchema),
  log: z.array(z.string()),
}).strict();

export type AdedonhaOptions = z.infer<typeof adedonhaOptionsSchema>;
export type AdedonhaAction = z.infer<typeof adedonhaActionSchema>;
export type AdedonhaView = z.infer<typeof adedonhaViewSchema>;
export type AdedonhaWord = z.infer<typeof adedonhaWordSchema>;
