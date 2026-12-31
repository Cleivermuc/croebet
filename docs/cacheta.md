# Cacheta

Cacheta está fora do Beta. Novas salas podem ser gratuitas ou usar Croins, com entrada, pote e prêmio transacionais na API, e as partidas oficiais concluídas contam nos rankings de vitórias e derrotas. O módulo mantém os controles de desenvolvimento com bots e o histórico do Croebet. Não aceita reentrada ou participação tardia. Salas Beta criadas antes da saída do Beta preservam essa origem, continuam gratuitas e fora dos rankings. Cachetão e Pif-Paf ficam fora deste módulo.

## Mesa

De duas a cinco pessoas recebem nove cartas de dois baralhos franceses sem curingas impressos. Cada cópia tem identidade própria. O servidor sorteia o carteador inicial. Quem está à direita dele começa. A vez segue em sentido horário e o carteador avança para o próximo assento ativo a cada rodada. A sala permite mudar o lado inicial e o sentido separadamente.

O lixo começa vazio. A primeira carta aberta é a vira. Por padrão, ela fica fora da mão e determina como curinga a carta seguinte do mesmo naipe. Depois do rei vem o ás. A sala também permite curinga da mesma cor ou nenhum curinga. Se a compra da vira estiver ativa, só vale na primeira compra e a referência permanece visível.

Na sua vez, compre do monte ou do topo do lixo. Descarte uma das dez cartas ou escolha uma batida válida. Se o monte acabar, o servidor embaralha as cartas descartadas exceto a do topo. Sem cartas para reciclar, ou com a reciclagem desligada, a rodada termina sem perda de vidas.

## Jogos e vidas

- Sequências têm pelo menos três cartas consecutivas do mesmo naipe. O ás pode ficar antes do dois ou depois do rei. Não liga rei e dois.
- Trincas usam cartas de um mesmo valor e naipes diferentes, no mínimo três. Sem o quarto naipe, o jogo admite até três naipes; com ele autorizado, admite o quarto. O curinga ocupa a vaga de um dos naipes.
- Cada jogo admite uma substituição por curinga. Usar outro curinga como carta natural depende de configuração.
- Na batida de nove, a décima carta vai para o lixo e os demais perdem uma vida. Na batida de dez, todas entram nos jogos, pelo menos um deles com quatro ou mais cartas, e os demais perdem duas vidas.
- Cada participante começa com sete vidas por padrão. Quem chega a zero deixa de receber cartas. Vence a última pessoa com vidas.

## Controles e variantes

Puxe uma carta do monte ou do lixo até a posição desejada. Arraste ou use Alt e as setas para reorganizar a mão. Para descartar, solte sobre o lixo, lance para cima em direção a ele ou selecione a carta e use o botão de descarte. Esc cancela o arraste. A ordenação é privada. **Organizar** coloca os jogos completos e os pares prováveis lado a lado. O número grande identifica o valor da carta. A cor acompanha o naipe no número e no símbolo. Paus é verde, espadas é azul, ouros é amarelo e copas é rosa. A estrela indica curinga. Os traços abaixo das cartas identificam os jogos e os pontos sugerem pares. Se houver várias saídas válidas, selecione a carta que quer deixar de fora e confira a indicada no botão de batida.

O aviso **Pifado** é público, permite blefe por padrão e sai na compra seguinte. É possível retirá-lo antes da disputa. Sem blefe, o servidor procura uma carta teoricamente útil, sem consultar as mãos adversárias ou a ordem do monte. A regra não garante que a carta ainda esteja disponível.

**Furar fila** começa desligado. A sala pode aceitar todos os adversários ou exigir aviso prévio. Com a segunda opção mantenha **Pifado** ativo. A janela padrão é de quatro segundos e só abre se ao menos um adversário elegível puder formar uma batida válida usando o descarte; sem essa possibilidade, a vez avança imediatamente. O pedido solicita ao servidor a melhor batida possível usando o descarte. O servidor resolve as tentativas juntas, primeiro por dez contra nove e depois por ordem de assento a partir do descarte. A sala também pode priorizar só a ordem ou empatar batidas do mesmo tipo sem perda. Durante uma janela aberta, uma tentativa inválida bloqueia novas tentativas de furar até a próxima rodada, sem afetar a vez normal.

Cada compra e descarte tem 60 segundos por padrão. Ao expirar, o servidor decide a ação e mantém o controle da vaga com a pessoa. Abandono transfere a vaga para um bot. Reconectar recupera a projeção atual, sem reiniciar prazos.

No formulário de criação e edição da sala, cada opção tem um ícone de informação alinhado à direita que abre uma explicação sem fechar o diálogo. Os textos ficam em [`settings-help.ts`](../apps/web/features/games/cacheta/settings-help.ts) e resumem as regras aplicadas pelo motor; apenas uma explicação fica aberta por vez e Esc ou um clique fora a fecha.

No lobby e no card de **Partidas abertas** da home, o cartão da sala traz dois badges em [`room-badges.tsx`](../apps/web/features/games/cacheta/room-badges.tsx): as vidas configuradas, apenas informativas, e **+N regras**, que abre um modal com as regras que a sala definiu fora do padrão, incluindo o curinga. As vidas ficam fora de N para não duplicar a informação. Sem nenhuma regra fora do padrão, o badge mostra **Sem regras** e o modal explica que só o padrão vale. O modal usa o mesmo diálogo dos demais cartões, com Esc e clique fora para fechar.

## Integração

Aplique a migração incremental `apps/api/drizzle/0084_cacheta.sql` pelo fluxo normal de publicação, junto com a API e a web atualizadas. A migração preserva o conteúdo de um cadastro provisório compatível e não substitui um módulo já vinculado. Se houver conflito de slug ou histórico, revise o vínculo no catálogo. A saída do Beta e a liberação de Croins e rankings são definidas no registro compartilhado do jogo; não há migração adicional e as partidas Beta antigas permanecem identificadas e fora das estatísticas oficiais. Para suspender novas entradas, desabilite o jogo no catálogo e preserve os registros das partidas.

A rota padrão é `/jogos/cacheta`. Com uma conta habilitada para desenvolvimento, selecione o modo de teste, configure o número de vagas e bots e inicie a sala. Os testes de integração exigem `TEST_DATABASE_URL` apontando exclusivamente para uma base marcada como `test`.

Os contratos e a busca por partições estão em [shared](../packages/shared/src/cacheta.ts). O [motor](../apps/api/src/modules/games/cacheta/engine.ts) valida novamente os IDs, o turno e a composição da batida. O [driver](../apps/api/src/modules/games/cacheta/driver.ts) usa o lock e os recibos do executor comum. Espectadores e replays recebem apenas eventos públicos, incluindo os jogos da batida. A [mesa](../apps/web/features/games/cacheta/module.tsx) usa o layout 2D compartilhado e as cores de carta do Flip 7.
