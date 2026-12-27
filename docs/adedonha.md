# Adedonha

Jogo de stop (adedanha) para grupos, pensado para quem joga conversando numa ligação. A cada rodada sorteia-se uma letra, todos escrevem ao mesmo tempo uma palavra por categoria e depois julgam as respostas dos outros. Usa a [base compartilhada dos jogos](backend-architecture.md#base-compartilhada-dos-jogos).

A Adedonha aparece como Beta no catálogo. Novas salas são gratuitas durante o beta. Para testar com bots, abra uma sala e use **Adicionar participante → Bot**. Com três vagas, uma pessoa pode jogar com dois bots.

## Sala

| Configuração | Limites | Padrão |
| --- | --- | --- |
| Jogadores | 3 a 12 vagas, com bots opcionais | 3 vagas |
| Rodadas | 1 a 10 | 3 |
| Tempo para responder | 30 a 180 s, de 15 em 15 | 60 s |
| Tempo para avaliar, por categoria | 15 a 90 s, de 15 em 15 | 30 s |
| Categorias | 4 a 12, até 24 caracteres, sem repetição | Nome, Animal, Lugar, Comida, Objeto, Filme ou série |
| Entrada em Croins | indisponível durante o beta | 0 |

Quem está na sala pode sugerir categorias. Há até 12 sugestões pendentes, e o host aceita ou recusa cada uma na configuração da sala. A configuração vale a partir do início da partida e não muda durante o jogo.

## Rodada

1. **Sorteio:** a etapa dura 2,5 s. K, W, X e Y ficam fora, e a letra não se repete na partida. Em revanches, o sorteio dá menos peso às letras usadas nas últimas cinco partidas da sequência. Quanto mais recente o uso, maior a redução, mas toda letra disponível ainda pode sair. Partidas antigas sem vínculo registrado encerram a consulta ao histórico.
2. **Respostas:** cada pessoa vê só o que escreveu e o contador de campos preenchidos dos outros. O texto é salvo durante a digitação e volta se a página for recarregada. O campo avisa quando a palavra não começa com a letra.
3. **Stop:** só é aceito com todas as categorias válidas. Uma resposta é válida quando começa com a letra e tem ao menos duas letras.
4. **Entrega:** após o Stop ou o fim do tempo, a mesa espera as respostas de todos por até 5 s e avança assim que chegam. Vale o que estava escrito. Resposta inválida conta como vazia.
5. **Avaliação, uma categoria por vez:** as palavras aparecem embaralhadas e sem autor. Todas começam como válidas e a pessoa marca as que reprova. Ninguém vota na própria palavra. A etapa fecha quando todos com algo a julgar confirmam, ou no fim do tempo.
6. **Revelação:** autores, resultado e pontos de cada palavra aparecem por 2 s.
7. **Placar da rodada:** avança quando todos tocam em "Estou pronto" ou após 12 s. A última rodada vai direto ao resultado.

Palavras iguais, sem considerar caixa, acentos, espaços e pontuação, formam uma única carta.

## Bots de teste

A API sorteia respostas de um banco para as categorias padrão e as registra uma por vez, com intervalos de 3 a 6 segundos. Categorias sem respostas no banco ficam em branco. Ao encerrar a escrita, valem as respostas agendadas até aquele momento. O plano fica no estado privado da partida e a mesa vê apenas o contador até a avaliação.

O Stop é humano por padrão. Em cenários de teste criados pela API com `botStop` ativo, cada bot que consegue preencher tudo antes do fim do tempo tem 25% de chance de agendar um Stop com mais 2 a 5 segundos de espera, se ainda houver tempo. Bots pontuam normalmente e não votam. Uma vaga abandonada fica vazia, e a mesa precisa de ao menos uma pessoa e três vagas ativas para continuar.

## Votação e pontos

- A palavra vale quando os votos a favor são maioria. No empate, zera. Em mesa de 3, um voto contra um derruba a palavra.
- Sem nenhum voto, a palavra vale.
- Marcação feita e não confirmada conta quando o tempo acaba. Quem não marcou nem confirmou não vota.

| Situação | Pontos |
| --- | --- |
| Válida e única | 10 |
| Válida e repetida | 5 |
| Especial: única, com mais de 10 letras e aprovada por todos os que podiam votar | 15 |
| Vazia ou anulada | 0 |

Espaços, hífens e pontuação não contam como letras. A especial ganha uma estrela discreta no canto da carta. Se faltar o voto de alguém, vale 10.

A mesa centraliza a letra, as categorias e os cartões próprios do jogo. O progresso usa barras para tempo, categorias e preenchimento individual. A avaliação mantém as cartas visíveis depois da confirmação e usa destaque de rejeição com rótulo e ícone. A contagem de confirmações aparece quando há mais de uma palavra, para proteger a autoria. Sorteio, Stop, confirmações e revelação respeitam movimento reduzido. A Action Bar compartilhada fica no fluxo da mesa.

O total de cada pessoa aparece na lateral e muda ao fim de cada rodada. Vence quem tiver mais pontos; empate divide o pote.

## Abandono e cancelamento

- Quem abandona perde a entrada e a vaga fica sem jogador. A pessoa não responde, não vota e não pode vencer. Palavras já em avaliação continuam na mesa.
- Com menos de 3 vagas ativas ou sem pessoas, a partida é cancelada. Quem ficou divide o pote; a sobra da divisão vai para as primeiras vagas. A partida cancelada não conta no ranking.
- O abandono coletivo aprovado segue a regra da plataforma e devolve as entradas.

## Privacidade

O servidor envia respostas em andamento apenas ao próprio jogador. Durante a avaliação, cada jogador recebe apenas suas próprias marcas de autoria e de voto. Após fechar a categoria, o resultado revela os pontos e os votos computados por palavra, em ordem de registro, com o avatar de cada votante. Resultados antigos sem votos individuais seguem disponíveis. O indicador de conexão usa o diretório online compartilhado da Croebet. Rascunhos de respostas e de votos ficam fora do replay.

## Implementação

| Parte | Local |
| --- | --- |
| Contratos e limites | `packages/shared/src/adedonha.ts` e `game-registry.ts` |
| Motor e driver | `apps/api/src/modules/games/adedonha/` |
| Tela | `apps/web/features/games/adedonha/` |
| Categorias e sugestões na sala | `lobby-list-field.tsx` e `lobby-idea.tsx` em `apps/web/features/games/` |
| Catálogo | migration [0080_adedonha](../apps/api/drizzle/0080_adedonha.sql) |
| Testes | `apps/api/tests/adedonha.test.mjs` e `tests/integration/adedonha.test.mjs` |

O motor é dono dos prazos. O driver usa `deferredAutomaticMs` e `concurrentActions`, porque todos agem ao mesmo tempo, e cada comando é preso à rodada e à etapa.

## Implantação

Aplique as migrations antes de subir a API e o web. A migration [0081_adedonha_rematch_history](../apps/api/drizzle/0081_adedonha_rematch_history.sql) acrescenta o vínculo opcional entre partidas, preservando os registros existentes. Em caso de rollback da API, mantenha a coluna e os vínculos gravados. O jogo é cadastrado desativado: envie a capa e ative em Admin → Jogos. Para voltar a uma release sem o módulo, encerre antes as salas e partidas de Adedonha e preserve a migration.

## Pendente

- Modo transmissão, para esconder as respostas de quem compartilha a tela.
- Fora da primeira versão: dicionário e chat próprio.
