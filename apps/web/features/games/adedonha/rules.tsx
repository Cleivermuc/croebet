import { BookOpen } from "lucide-react";
import { adedonhaOptionsSchema, type Lobby } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function AdedonhaRules({ options }: { options: Lobby["options"] }) {
  const { rounds, answerSeconds, ratingSeconds, categories } = adedonhaOptionsSchema.parse(options);
  return <Dialog><DialogTrigger asChild><Button variant="secondary" className="w-full"><BookOpen className="size-4" aria-hidden="true" />Regras</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[85dvh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto" data-lenis-prevent>
      <DialogTitle>Como jogar Adedonha</DialogTitle>
      <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted">
        <li>Cada rodada sorteia uma letra. Escreva uma palavra que comece com ela em cada categoria.</li>
        <li>Quem preencher tudo pode dar <strong className="text-foreground">Stop!</strong> e encerrar a rodada para todos. Vale o que cada um já escreveu.</li>
        <li>Na avaliação, as palavras aparecem sem o nome de quem escreveu. Toque nas que você reprova e confirme. Ninguém vota na própria palavra.</li>
        <li>A palavra só vale quando os votos a favor são maioria. No empate, ela zera.</li>
        <li>Palavra única vale 10 pontos e repetida vale 5. Única, com mais de 10 letras e aprovada por todos, ganha a estrela e vale 15.</li>
        <li>O placar muda ao fim de cada rodada. Os pontos de cada palavra aparecem quando a partida termina.</li>
        <li>Quem sai perde a entrada. Com menos de três jogadores, a partida é cancelada e os que ficaram dividem o pote.</li>
      </ol>
      <p className="mt-5 text-xs text-muted">Sua configuração: {rounds} {rounds === "1" ? "rodada" : "rodadas"}, {answerSeconds} s para responder,
        {" "}{ratingSeconds} s por categoria para avaliar e {categories.length} categorias.</p>
    </DialogContent>
  </Dialog>;
}
