import type { CachetaOptions } from "@croebet/shared";

/** Explicações das opções da sala de Cacheta, baseadas nas regras do motor. */
export const cachetaSettingHelp: Record<Exclude<keyof CachetaOptions, "mode">, string> = {
  lives:
    "Vidas iniciais de cada jogador. Quem bate com 9 tira 1 vida dos adversários; com 10, tira 2. Ao zerar, o jogador é eliminado e vence o último com vidas.",
  wild:
    "Define as cartas curinga a partir da vira: a carta seguinte do mesmo naipe, nos dois naipes da mesma cor, ou nenhuma. Depois do K vem o A.",
  ace:
    "Onde o Ás pode entrar nas sequências: antes do 2, depois do K, ou nas duas pontas.",
  timer:
    "Tempo limite para comprar e descartar em cada vez. Se acabar, o servidor joga automaticamente pela pessoa.",
  announce:
    "Aviso público de que o jogador está Pifado. “Pode blefar” libera o aviso; “Sem blefe” só aceita se existir alguma carta que completaria uma batida com a mão atual; “Desativada” remove o aviso.",
  reset:
    "Quando o aviso “Pifado” deixa de valer automaticamente: na compra seguinte, no descarte ou só no início da próxima rodada.",
  claim:
    "Permite que adversários tentem bater usando o descarte de quem jogou. “Desativado” desliga a disputa; “Só Pifado” exige aviso prévio; “Todos” libera qualquer adversário. Quem tenta e não bate fica queimado até a próxima rodada.",
  seconds:
    "Tempo, em segundos, para os adversários pedirem o descarte e tentarem furar fila.",
  priority:
    "Como resolver pedidos de furar fila. “10 vence 9” prioriza a batida de 10 e depois a ordem da mesa; “Ordem da mesa” usa só a ordem dos assentos a partir de quem descartou; “Empate sem perda” mantém 10 sobre 9, mas empata pedidos do mesmo tipo sem tirar vidas.",
  first:
    "Quem começa cada rodada: o jogador à direita ou à esquerda do carteador.",
  direction:
    "Sentido em que a vez passa na mesa: horário ou anti-horário. O carteador também avança nesse sentido.",
  finish:
    "Quais batidas são aceitas: bater com 9 deixando uma carta de fora, bater com as 10 cartas, ou ambas.",
  ponta:
    "Para bater com as 10 cartas, exige pelo menos um jogo com 4 ou mais cartas. Desligado, qualquer divisão que use as 10 cartas vale.",
  natural:
    "Desligado, o curinga só pode substituir uma carta. Ligado, ele também pode ser usado como a própria carta impressa; cada jogo continua aceitando só uma substituição por curinga.",
  fourthSuit:
    "Permite jogos de mesmo valor com quatro naipes diferentes (quatro cartas), inclusive com um curinga no lugar de um naipe. Desligado, o limite é três naipes.",
  takeVira:
    "Permite que quem começa a rodada compre a carta da vira na primeira compra. Depois disso, ela continua valendo como referência do curinga.",
  takeDiscard:
    "Permite comprar a carta do topo do lixo durante a vez, quando houver carta disponível.",
  recycle:
    "Quando o monte acaba, embaralha o lixo de volta no monte mantendo o topo no lixo. Desligado, ou sem cartas para reciclar, a rodada termina sem perda de vidas.",
};
