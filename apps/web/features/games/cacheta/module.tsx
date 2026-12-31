'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUp10, Bot, Check, Clock3, Club, Heart, WandSparkles } from 'lucide-react';
import {
  cachetaLabel,
  cachetaViewSchema,
  rankOf,
  solveCacheta,
  suitOf,
  wildFaces,
  type CachetaAction,
  type CachetaView,
  type MatchParticipant,
} from '@croebet/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  tableViewerSeat,
  type GamePresentation,
  type GameTableProps,
} from '../game-module';
import { GameControls } from '../game-controls';
import { GameActionPlayer } from '../game-action-bar';
import { CancellationNotice } from '../match-cancellation';
import { GameTableLayout } from '../game-table-layout';
import { GamePlayerRow, GamePlayersPanel } from '../game-players-panel';
import { playerProfile } from '../player-name';
import { ProfileAvatar } from '@/features/profile/profile-link';
import { CardTable } from '../table-2d/card-table';
import {
  CardDeck,
  GameCard,
  LocalPlayerSeat,
  PlayerSeat,
  type TableHeader,
} from '../table-2d/components';
import { Face } from './card';
import { Hand, type Insertion } from './hand';
import { cachetaHistory } from './history';
import { relativeRect } from '../table-2d/motion';
import { useCachetaMotion } from './motion';
import { useCachetaDrag } from './drag';

function Clock({ deadline }: { deadline: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () =>
      setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [deadline]);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-sm tabular-nums text-muted',
        left !== null && left <= 5 && 'text-flip-red',
      )}
    >
      <Clock3 className='size-4' />
      {left ?? '–'}s
    </span>
  );
}

type Props = {
  state: CachetaView;
  seat?: number;
  participants: MatchParticipant[];
  busy: boolean;
  play: (a: CachetaAction) => Promise<void>;
  replay: boolean;
  header?: TableHeader;
  motion?: GameTableProps['tableMotion'];
  onAnimating?: GameTableProps['onAnimating'];
  notice?: ReactNode;
  controls?: ReactNode;
  audio?: GameTableProps['audio'];
};
const shape = 'aspect-2/3 w-(--table-card-width) rounded-[16%/11%]';
const opponentCardWidth =
  '[--table-card-width:clamp(2rem,9cqi,2.75rem)] sm:[--table-card-width:clamp(2.5rem,5.6cqi,4.75rem)]';
export function CachetaTable({
  state: s,
  seat,
  participants,
  busy,
  play,
  replay,
  header,
  notice,
  controls,
  audio,
  motion = {},
  onAnimating,
}: Props) {
  const board = useRef<HTMLElement>(null);
  const [picked, pick] = useState<number | null>(null);
  const selected = picked !== null && s.hand.includes(picked) ? picked : null;
  const wilds = wildFaces(s.vira, s.options);
  const current = seat === undefined ? null : s.players[seat];
  const playing =
    !!current?.lives && !!s.hand.length && !s.result && !replay && !controls;
  const draw = playing && seat === s.turn && s.phase === 'draw';
  const drop = playing && seat === s.turn && s.phase === 'drop';
  const [insert, setInsert] = useState<Insertion | null>(null);
  const [order, setOrder] = useState(s.hand);
  const cards = order.filter((id) => s.hand.includes(id));
  const added = s.hand.filter((id) => !order.includes(id));
  if (added.length || cards.length !== order.length) {
    cards.splice(
      insert?.step === s.step ? insert.index : cards.length,
      0,
      ...added,
    );
    setOrder(cards);
  }
  const layout = cards.join(',');
  const plan = useMemo(
    () =>
      solveCacheta(
        layout ? layout.split(',').map(Number) : [],
        s.vira,
        s.options,
      ),
    [layout, s.vira, s.options],
  );
  const arrange = (next: number[]) => {
    if (next.some((id, i) => cards[i] !== id)) {
      setOrder(next);
      audio?.play('card');
    }
  };
  const releaseRef = useCachetaMotion(
    board,
    s,
    seat,
    replay,
    motion,
    onAnimating,
  );
  const lastStep = useRef(s.step);
  useEffect(() => {
    if (!replay && s.step === lastStep.current + 1) {
      if (s.move === 'draw') audio?.play('card');
      if (s.move === 'drop' || s.move === 'win') audio?.play('discard');
    }
    lastStep.current = s.step;
  }, [s.step, s.move, replay, audio]);
  const base = { seat: seat ?? 0, step: s.step };
  const buy =
    (source: 'stock' | 'discard' | 'vira', index = s.hand.length) =>
    () => {
      setInsert({ index, step: s.step + 1 });
      void play({ ...base, type: 'cacheta-draw', source });
    };
  function captureSelection(card: number) {
    const root = board.current,
      button = root?.querySelector('[data-cacheta-card="' + card + '"]');
    if (root && button)
      releaseRef.current = {
        step: s.step,
        rect: relativeRect(button, root.getBoundingClientRect()),
        angle: 0,
      };
  }
  const discard = (card: number) =>
    void play({ ...base, type: 'cacheta-drop', card });
  useCachetaDrag(board, releaseRef, {
    step: s.step,
    canDraw: draw && !busy,
    canDrop: drop && !busy,
    buy: (source, index) => buy(source, index)(),
    discard,
  });
  const profile = (i: number) =>
    playerProfile(participants, i, s.players[i].name);
  const active = (i: number) =>
    !s.result && s.phase !== 'claim' && i === s.turn;
  const lives = (i: number) => {
    const p = s.players[i],
      before = s.result?.before[i];
    return (
      <span className='inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums'>
        <Heart className='size-3.5 fill-current text-brand' />
        {before !== undefined && before !== p.lives && <span>{before} → </span>}
        {p.lives}
      </span>
    );
  };
  const flag = (i: number) => {
    const p = s.players[i];
    return !p.lives
      ? 'Eliminado'
      : p.burned
        ? 'Queimado'
        : p.ready
          ? 'Pifado'
          : null;
  };
  const aside = (
    <GamePlayersPanel>
      {s.players.map((p, i) => (
        <GamePlayerRow
          key={i}
          seat={i}
          profile={profile(i)}
          current={active(i)}
          inactive={!p.lives}
          bot={p.kind === 'normal'}
          detail={flag(i) ?? p.count + ' cartas'}
          summary={lives(i)}
        />
      ))}
    </GamePlayersPanel>
  );
  const result = s.result;
  const showedWin = (i: number) => !!result?.win && result.winner === i;
  const showHand =
    !!current?.lives &&
    !!s.hand.length &&
    !replay &&
    seat !== undefined &&
    !showedWin(seat);
  const opponent = (i: number) => {
    const p = s.players[i];
    return (
      <PlayerSeat
        profile={profile(i)}
        seat={i}
        current={active(i)}
        turnHighlight='seat'
        inactive={!p.lives}
        summary={lives(i)}
        identityClassName='flex-wrap justify-center [&>div]:max-w-full [&>div]:shrink-0'
        identityBadge={
          <>
            {p.kind === 'normal' && (
              <Bot aria-label='Bot' className='size-3.5 shrink-0 text-muted' />
            )}
            {flag(i) && (
              <Badge
                size='sm'
                variant='secondary'
                className='shrink-0 whitespace-nowrap'
              >
                {flag(i)}
              </Badge>
            )}
          </>
        }
        className={cn('max-w-full max-sm:[&_p]:text-xs', opponentCardWidth)}
      >
        {p.lives > 0 && p.count > 0 && !showedWin(i) && (
          <div
            className='flex items-center justify-center gap-2'
            aria-label={`${p.count} ${p.count === 1 ? 'carta' : 'cartas'}`}
          >
            <div
              aria-hidden
              className='flex shrink-0 [&>*+*]:-ml-[calc(var(--table-card-width)*0.65)]'
            >
              {[0, 1, 2].map((k) => (
                <span
                  data-ct-bot={k === 1 ? i : undefined}
                  className={cn('relative block shadow-sm', shape)}
                  key={k}
                >
                  <Face />
                </span>
              ))}
            </div>
            <span
              aria-hidden
              className='text-2xl font-semibold tabular-nums text-muted'
            >
              {p.count}
            </span>
          </div>
        )}
      </PlayerSeat>
    );
  };
  const winDisplay = result?.win && result.winner !== null && (
    <div className='flex max-w-full flex-col items-center gap-2.5 rounded-panel bg-surface/90 p-3 shadow-lg ring-1 ring-contrast/10'>
      <div className='flex flex-wrap items-center justify-center gap-2 text-sm font-semibold'>
        <ProfileAvatar profile={profile(result.winner)} size='sm' />
        <span>
          {s.players[result.winner].name} bateu com{' '}
          {result.win.discard === null ? 10 : 9}
        </span>
      </div>
      <div className='flex flex-wrap items-center justify-center gap-3'>
        {result.win.groups.map((g, i) => (
          <div
            key={i}
            className='flex gap-1'
            aria-label={g.map(cachetaLabel).join(' ')}
          >
            {g.map((id) => (
              <span
                key={id}
                data-ct-win-card={id}
                className='relative block h-14 w-9 shrink-0 shadow-sm sm:h-[4.75rem] sm:w-[3.15rem]'
              >
                <Face id={id} wild={wilds.includes(id % 52)} />
              </span>
            ))}
          </div>
        ))}
        {result.win.discard !== null && (
          <div className='flex flex-col items-center gap-0.5 pl-1 opacity-75'>
            <span
              data-ct-win-card={result.win.discard}
              className='relative block h-14 w-9 shrink-0 shadow-sm sm:h-[4.75rem] sm:w-[3.15rem]'
            >
              <Face
                id={result.win.discard}
                wild={wilds.includes(result.win.discard % 52)}
              />
            </span>
            <span className='text-[10px] leading-none text-muted'>Saiu</span>
          </div>
        )}
      </div>
    </div>
  );
  const center = (
    <div className='pointer-events-auto flex flex-col items-center gap-4 @[47rem]/table-oval:-translate-y-12 max-sm:[--table-card-width:clamp(2rem,10.5cqi,2.75rem)] max-sm:[@media(max-height:745px)]:gap-[5px]'>
      {winDisplay || (
        <div className='flex items-center gap-4 [&>div]:grid [&>div]:justify-items-center [&>div]:gap-2 [&>div]:text-sm [&>div]:text-muted [&_[data-ct-pile]]:relative [&_[data-ct-pile]]:touch-none [&_[data-ct-pile]]:select-none [&_[data-ct-pile]_button:not(:disabled)]:cursor-grab [&_[data-ct-pile]_button:not(:disabled)]:transition-[translate,box-shadow] [&_[data-ct-pile]_button:not(:disabled)]:duration-[160ms] [&_[data-ct-pile]_button:not(:disabled)]:ease-out motion-reduce:[&_[data-ct-pile]_button]:transition-none [&_[data-ct-pile]_button:not(:disabled):hover]:-translate-y-1'>
          <div>
            <div data-ct-pile='vira'>
              <GameCard
                className={cn(shape, s.tookVira && 'opacity-60')}
                disabled={busy}
                label={'Vira ' + cachetaLabel(s.vira)}
                onChoose={
                  draw && s.firstDraw && s.options.takeVira
                    ? buy('vira')
                    : undefined
                }
              >
                <Face id={s.vira} />
              </GameCard>
            </div>
            {s.tookVira ? 'Usada' : 'Vira'}
          </div>
          <div>
            <div data-ct-pile='stock'>
              <CardDeck
                className={cn(
                  shape,
                  'shadow-[0_3px_var(--color-flip-card-back),0_5px_var(--color-flip-card)]',
                  draw && 'ring-2 ring-brand',
                )}
                count={s.stockCount}
                label={'Comprar do monte, ' + s.stockCount + ' cartas'}
                disabled={busy}
                onChoose={draw ? buy('stock') : undefined}
              >
                <Face />
              </CardDeck>
            </div>
            Monte
          </div>
          <div>
            <div
              data-ct-pile='discard'
              className="after:pointer-events-none after:absolute after:-inset-[5px] after:scale-[0.92] after:rounded-[18%/12%] after:border-2 after:border-dashed after:border-brand after:opacity-0 after:transition-[opacity,scale] after:duration-[130ms] after:content-[''] in-data-[ct-aim]:after:scale-100 in-data-[ct-aim]:after:opacity-80 in-data-[ct-aim=hit]:after:scale-[1.14] in-data-[ct-aim=hit]:after:border-solid in-data-[ct-aim=hit]:after:bg-[#ff2c6724] in-data-[ct-aim=hit]:after:opacity-100 in-data-[ct-aim=hit]:after:shadow-[0_0_20px_#ff2c6760]"
            >
              <GameCard
                key={s.top ?? 'empty'}
                className={cn(
                  shape,
                  'bg-contrast/6',
                  s.top === null
                    ? 'border border-dashed border-contrast/20'
                    : '',
                )}
                disabled={busy}
                label={
                  s.top === null
                    ? 'Descarte vazio'
                    : 'Descarte ' + cachetaLabel(s.top)
                }
                onChoose={
                  draw && s.top !== null && s.options.takeDiscard
                    ? buy('discard')
                    : undefined
                }
              >
                {s.top !== null ? (
                  <Face id={s.top} wild={wilds.includes(s.top % 52)} />
                ) : null}
              </GameCard>
            </div>
            Lixo
          </div>
        </div>
      )}
      {/* {wilds.length>0 && <span className="flex items-center gap-1.5 rounded-full bg-contrast/6 px-2.5 py-1 text-xs font-medium"><Star className="size-3 fill-flip-yellow text-flip-yellow"/>Curinga {wilds.map(cachetaLabel).join(" · ")}</span>} */}
    </div>
  );
  const win10 = plan.wins.find((w) => w.discard === null);
  const win9 =
    plan.wins.find((w) => w.discard !== null && selected === w.discard) ??
    plan.wins.find((w) => w.discard !== null);
  const playerLabel = (i: number) => <GameActionPlayer profile={profile(i)} />;
  const title = result ? (
    result.winner !== null ? (
      <>
        {playerLabel(result.winner)} bateu com{' '}
        {result.win?.discard === null ? 10 : 9}
      </>
    ) : result.reason === 'tie' ? (
      'Empate sem perda'
    ) : (
      'Monte esgotado'
    )
  ) : s.phase === 'claim' ? (
    'Disputa pelo descarte'
  ) : draw ? (
    'Sua vez de comprar'
  ) : drop ? (
    selected === null ? (
      'Escolha uma carta'
    ) : (
      cachetaLabel(selected) + ' selecionado'
    )
  ) : (
    <>Vez de {playerLabel(s.turn)}</>
  );
  const status = (
    <span className='inline-flex flex-wrap items-center justify-center gap-2'>
      {title}
      {!replay && !controls && s.deadline > 0 && (
        <Clock deadline={s.deadline} />
      )}
    </span>
  );
  const sortToolbar = (
    <div className='flex flex-wrap items-center justify-end gap-1 text-xs'>
      <Button
        size='icon-sm'
        variant='secondary'
        className='px-2'
        onClick={() =>
          arrange([...plan.groups.flat(), ...plan.pairs.flat(), ...plan.loose])
        }
      >
        <WandSparkles className='size-4' />
      </Button>
      <Button
        size='icon-sm'
        variant='flat'
        className='px-2'
        onClick={() =>
          arrange(
            [...cards].sort(
              (a, b) => suitOf(a) - suitOf(b) || rankOf(a) - rankOf(b),
            ),
          )
        }
      >
        <Club className='size-4' />
      </Button>
      <Button
        size='icon-sm'
        variant='flat'
        className='px-2'
        onClick={() =>
          arrange(
            [...cards].sort(
              (a, b) => rankOf(a) - rankOf(b) || suitOf(a) - suitOf(b),
            ),
          )
        }
      >
        <ArrowUp10 className='size-4' />
      </Button>
      <span
        className='inline-flex items-center gap-2 whitespace-nowrap bg-contrast/6 rounded-full p-2'
        title='Cartas em jogos completos'
      >
        <Check className='size-4 text-tertiary' />
        {plan.coverage} de {cards.length}
      </span>
    </div>
  );
  const hand = seat !== undefined && (
    <LocalPlayerSeat
      label='Cartas da sua vaga'
      regionClassName='min-w-0 max-w-full'
      profile={profile(seat)}
      seat={seat}
      current={active(seat)}
      turnHighlight='seat'
      inactive={!current?.lives}
      identityClassName='flex-wrap justify-between gap-2 [&>div]:max-w-full px-2'
      identityBadge={
        <>
          {lives(seat)}
          {flag(seat) && (
            <Badge
              size='sm'
              variant='secondary'
              className='shrink-0 whitespace-nowrap'
            >
              {flag(seat)}
            </Badge>
          )}
        </>
      }
      summary={playing ? sortToolbar : undefined}
      className='mx-auto w-fit max-w-full max-sm:p-1.5'
    >
      {showHand ? (
        <Hand
          state={s}
          cards={cards}
          arrange={arrange}
          selected={playing ? selected : null}
          choose={playing ? pick : () => {}}
          plan={plan}
          onDiscard={
            drop && !busy
              ? (id) => {
                  captureSelection(id);
                  discard(id);
                }
              : undefined
          }
        />
      ) : null}
    </LocalPlayerSeat>
  );
  const actions = (
    <div className='flex flex-wrap items-center justify-center gap-2'>
      {draw && (
        <>
          <Button disabled={busy} onClick={buy('stock')}>
            Monte
          </Button>
          {s.top !== null && s.options.takeDiscard && (
            <Button
              variant='secondary'
              disabled={busy}
              onClick={buy('discard')}
            >
              Lixo
            </Button>
          )}
          {s.firstDraw && s.options.takeVira && (
            <Button variant='secondary' disabled={busy} onClick={buy('vira')}>
              Vira
            </Button>
          )}
        </>
      )}
      {drop && (
        <>
          <Button
            disabled={busy || selected === null}
            onClick={() => {
              if (selected !== null) {
                captureSelection(selected);
                discard(selected);
              }
            }}
          >
            Descartar
          </Button>
          {win9 && (
            <Button
              disabled={busy}
              onClick={() => {
                captureSelection(win9.discard!);
                void play({ ...base, type: 'cacheta-win', win: win9 });
              }}
            >
              Bater 9 · sai {cachetaLabel(win9.discard!)}
            </Button>
          )}
          {win10 && (
            <Button
              disabled={busy}
              onClick={() => play({ ...base, type: 'cacheta-win', win: win10 })}
            >
              Bater 10
            </Button>
          )}
        </>
      )}
      {playing && s.canAnnounce && (
        <Button
          className='bg-quaternary'
          disabled={busy}
          onClick={() => play({ ...base, type: 'cacheta-announce' })}
        >
          Pifado
        </Button>
      )}
      {playing && current?.ready && s.phase !== 'claim' && (
        <Button
          variant='secondary'
          disabled={busy}
          onClick={() => play({ ...base, type: 'cacheta-withdraw' })}
        >
          Retirar aviso
        </Button>
      )}
      {playing && s.canClaim && (
        <Button
          disabled={busy}
          title='Se não bater, você fica queimado nesta rodada.'
          onClick={() => play({ ...base, type: 'cacheta-claim' })}
        >
          Furar fila
        </Button>
      )}
    </div>
  );
  const table = (
    <CardTable
      board={board}
      header={header}
      isReplay={replay}
      data-testid='cacheta-table'
      data-ct-live={showHand || undefined}
      aria-label='Mesa de Cacheta'
      className='[&_[data-table-deck-count]]:text-[#f9f9f9] [&_[data-table-deck-count]]:text-[calc(var(--table-card-width)*0.54)] [&_[data-table-deck-count]]:tracking-[-0.05em] [&_[data-table-deck-count]]:font-[550] [&_[data-table-surface]]:[--table-card-width:clamp(3.5rem,min(8cqi,10.8dvh),5.5rem)] max-sm:data-[ct-live]:[&_[data-table-surface]]:top-[5.5rem] max-sm:data-[ct-live]:[&_[data-table-surface]]:bottom-[min(34dvh,18rem)] max-sm:data-[ct-live]:[&_[data-table-surface]]:[--table-card-width:clamp(2.15rem,11.25vw,3.4rem)] max-sm:data-[ct-live]:[&_[data-table-playfield]>div]:pt-3 max-sm:data-[ct-live]:[&_[data-table-playfield]>div]:pb-[calc(min(35dvh,18rem)-1.5rem)] max-sm:data-[ct-live]:[&_[data-table-playfield]>div]:gap-y-2'
      hand={hand}
      actionBar={{
        wide: replay,
        inlineStatus: true,
        status,
        children: controls ?? actions,
      }}
      table={{
        count: s.players.length,
        localSeat: seat,
        center,
        centerSpace: <span className='h-48' />,
        seat: opponent,
      }}
    />
  );
  const history = useMemo(
    () => cachetaHistory(s, participants),
    [s, participants],
  );
  return header ? (
    <GameTableLayout aside={aside} history={history}>
      {notice}
      {table}
    </GameTableLayout>
  ) : (
    table
  );
}

function Table({
  room,
  game,
  busy,
  play,
  viewerId,
  controls,
  exit,
  resultControl,
  replayControls,
  audio,
  tableMotion,
  onAnimating,
  replayDelay,
}: GameTableProps) {
  const state = useMemo(
    () => cachetaViewSchema.parse(room.state),
    [room.state],
  );
  const seat = tableViewerSeat(room, viewerId);
  return (
    <CachetaTable
      key={room.code + ':' + state.round + ':' + seat}
      state={state}
      seat={seat}
      busy={busy || room.status !== 'playing'}
      play={play}
      motion={{
        timeScale: replayDelay ? 1000 / replayDelay : 1,
        ...tableMotion,
      }}
      onAnimating={onAnimating}
      replay={!!replayControls}
      participants={room.participants}
      audio={audio}
      controls={replayControls ?? resultControl}
      notice={<CancellationNotice match={room} />}
      header={{
        identity: (
          <>
            <span data-game-title className='text-sm font-medium'>
              {game.name}
            </span>
            {room.development ? (
              <Badge>Dev</Badge>
            ) : room.beta ? (
              <Badge>Beta</Badge>
            ) : null}
          </>
        ),
        controls: (
          <GameControls
            audio={audio}
            developmentControls={controls}
            exit={exit}
          />
        ),
      }}
    />
  );
}
export const presentation: GamePresentation = {
  Table,
  managesLive: false,
  result: (room) => {
    const s = cachetaViewSchema.parse(room.state);
    return {
      round: s.round,
      scoreLabel: 'vidas',
      scoreIcon: Heart,
      players: s.players.map((p, seat) => ({
        seat,
        name: p.name,
        score: p.lives,
        roundScore: p.lives - (s.result?.before[seat] ?? p.lives),
        winner: s.winners.includes(seat),
      })),
    };
  },
};
