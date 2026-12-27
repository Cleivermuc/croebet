import { randomInt } from "node:crypto";
import { adedonhaDefaultCategories, adedonhaKey } from "@croebet/shared";
import { shuffled } from "../social/common.ts";

// Each column follows the order of the default categories.
const bank: Record<string, string[]> = {
  A: ["Ana|Amanda", "anta|abelha", "Aracaju|Argentina", "arroz|abacate", "agulha|almofada", "Avatar|Aladdin"],
  B: ["Bruno|Beatriz", "baleia|borboleta", "Brasília|Bahia", "banana|brigadeiro", "banco|balde", "Barbie|Batman"],
  C: ["Carlos|Camila", "cavalo|coelho", "Curitiba|Canadá", "cuscuz|cenoura", "cadeira|copo", "Carros|Coraline"],
  D: ["Daniel|Débora", "dromedário|doninha", "Dinamarca|Diadema", "damasco|doce de leite", "dado|dominó", "Dark|Duna"],
  E: ["Eduardo|Elisa", "elefante|esquilo", "Egito|Espanha", "empada|ervilha", "escova|espelho", "Encanto|Enrolados"],
  F: ["Felipe|Fernanda", "foca|formiga", "Fortaleza|França", "farofa|feijão", "faca|fogão", "Frozen|Friends"],
  G: ["Gabriel|Gabriela", "gato|girafa", "Goiânia|Grécia", "goiaba|gelatina", "garfo|garrafa", "Garfield|Gladiador"],
  H: ["Heitor|Helena", "hipopótamo|hiena", "Honduras|Havana", "hambúrguer|homus", "haste|helicóptero", "Hércules|House"],
  I: ["Igor|Isabela", "iguana|impala", "Itália|Irlanda", "inhame|iogurte", "ímã|isqueiro", "Interestelar|Invencível"],
  J: ["João|Júlia", "jacaré|javali", "Japão|Joinville", "jaca|jabuticaba", "janela|jarra", "Jumanji|Jurassic Park"],
  L: ["Lucas|Laura", "leão|lagarto", "Lisboa|Londres", "lasanha|laranja", "lápis|livro", "Luca|Lost"],
  M: ["Marina|Miguel", "macaco|morcego", "Manaus|México", "manga|macarrão", "martelo|mochila", "Matrix|Moana"],
  N: ["Nina|Nelson", "narval|naja", "Natal|Noruega", "nabo|nhoque", "navalha|novelo", "Naruto|Nimona"],
  O: ["Olívia|Otávio", "onça|ovelha", "Osasco|Oslo", "omelete|ostra", "óculos|organizador", "Oppenheimer|Ozark"],
  P: ["Paula|Pedro", "pato|pinguim", "Paris|Portugal", "pão|pipoca", "panela|pincel", "Pinóquio|Pocahontas"],
  Q: ["Quirino|Quitéria", "quati|quero-quero", "Quebec|Quito", "queijo|quindim", "quadro|quebra-cabeça", "Quarteto Fantástico|Que Horas Ela Volta?"],
  R: ["Rafael|Renata", "rato|raposa", "Recife|Roma", "rapadura|risoto", "rádio|régua", "Ratatouille|Rocky"],
  S: ["Sara|Samuel", "sapo|suricato", "Salvador|Suécia", "salada|sorvete", "sapato|sofá", "Shrek|Superman"],
  T: ["Tiago|Tatiana", "tatu|tigre", "Teresina|Tóquio", "tapioca|tomate", "tesoura|toalha", "Titanic|Tarzan"],
  U: ["Ulisses|Úrsula", "urubu|urso", "Uberaba|Uruguai", "uva|umbu", "ukulele|urna", "Up|Um Lugar Silencioso"],
  V: ["Vítor|Vitória", "vaca|vespa", "Vitória|Veneza", "vatapá|vinagrete", "vaso|violão", "Vingadores|Viva"],
  Z: ["Zélia|Zeca", "zebra|zebu", "Zâmbia|Zurique", "zabaione", "zíper|zabumba", "Zootopia|Zorro"],
};

const categoryKeys = adedonhaDefaultCategories.map(adedonhaKey);

export function planAdedonhaBot(seat: number, categories: string[], letter: string, now: number, deadline: number, allowStop: boolean) {
  let at = now;
  const moves = shuffled(categories.map((_, category) => category)).flatMap(category => {
    const key = adedonhaKey(categories[category]);
    const choices = bank[letter]?.[categoryKeys.indexOf(key)]?.split("|");
    if (!choices) return [];
    at += randomInt(3_000, 6_001);
    return at < deadline ? [{ at, seat, category, text: choices[randomInt(choices.length)] }] : [];
  });
  const stopAt = at + randomInt(2_000, 5_001);
  return {
    moves,
    stop: allowStop && moves.length === categories.length && stopAt < deadline && randomInt(4) === 0
      ? { at: stopAt, seat } : null,
  };
}
