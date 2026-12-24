import { useEffect, useRef, useState } from 'react';
import { TIME } from '../../config/balance.ts';
import type { GameEvent } from '../../contracts/api.ts';
import type { GameState, TaskKind } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames, theBuilding } from '../../copy/names.ts';
import { Badge, Icon, ProgressBar, useKeptFocus } from '../clay/index.ts';
import { buildingName, midSentence, taskName } from '../format.ts';
import { CommandButton, useGameAccess, useGameValue } from '../game.tsx';
import { StartAgain } from '../windows/StartAgain.tsx';
import './PlayerStatus.css';

interface Status { task: string; where: string; travelling: boolean; progress: number; left: number; done: number }

function doingOf({ player, tasks, buildings, proposals }: GameState): Status | null {
  const { job } = player;
  const task = job && tasks.find(({ id }) => id === job.taskId);
  if (!task) return null;
  const building = buildings.find(({ id }) => id === task.buildingId);
  const name = building ? buildingName(building) : '';
  const proposal = proposals.find(({ id }) => id === task.proposalId);
  return {
    task: taskName(task),
    where: proposal ? t('ui.player.client', { client: nameAt(peopleNames, proposal.clientNameIndex) })
      : task.place === 'site' || !name ? name : t('ui.player.shop', { building: theBuilding(name) }),
    travelling: job.phase === 'travel',
    progress: Math.floor(100 * job.elapsedTicks / job.totalTicks),
    left: Math.ceil((job.totalTicks - job.elapsedTicks) / TIME.ticksPerSecond),
    done: Math.floor(job.elapsedTicks / TIME.ticksPerSecond),
  };
}

function Doing({ task, where, travelling, progress, left, done }: Status) {
  return (
    <>
      <div className="player-task">
        <strong>{task}</strong>
        {where && <span>{where}</span>}
        <ProgressBar label={task} value={progress} tone={travelling ? 'warning' : 'good'} />
        <span>{t(travelling ? 'ui.player.travelling' : 'ui.player.working', { seconds: left })}</span>
      </div>
      <div className="player-stop">
        <CommandButton small command={{ type: 'abandonTask' }} label={t('ui.player.stopTask', { task })}>{t('ui.player.stop')}</CommandButton>
        <span>{travelling ? t('ui.player.loseTrip') : done ? t('ui.player.loseWork', { seconds: done }) : t('ui.player.loseNothing')}</span>
      </div>
    </>
  );
}

/** Four seconds of game time, so that a pause does not use them up. */
const DONE_TICKS = 40;

function doneText(kind: TaskKind, task: string): string {
  if (kind === 'proposal') return t('ui.player.proposalSent');
  return t(kind === 'issue' ? 'ui.player.solved' : 'ui.player.done', { task: midSentence(task) });
}

/** What the player has just finished, for a moment. Tasks are named while they last: the event comes when they are gone. */
function useDone(): string | null {
  const { store } = useGameAccess();
  const [done, setDone] = useState({ text: '', until: 0 });
  useEffect(() => {
    let last = { id: '', name: '' };
    const follow = () => {
      const { player, tasks } = store.getState();
      const task = player.job && tasks.find(({ id }) => id === player.job!.taskId);
      if (task) last = { id: task.id, name: taskName(task) };
    };
    const hear = (events: readonly GameEvent[]) => {
      const { player } = store.getState();
      for (const event of events) {
        // A meeting has a screen of its own.
        if (event.type !== 'taskCompleted' || event.kind === 'meeting') continue;
        // A worker may finish what the player dropped.
        if (event.actorId !== player.id || event.taskId !== last.id) continue;
        setDone({ text: doneText(event.kind, last.name), until: store.getState().tick + DONE_TICKS });
      }
    };
    follow();
    const stops = [store.subscribe(follow), store.onEvents(hear)];
    return () => { for (const stop of stops) stop(); };
  }, [store]);
  return useGameValue((state) => state.tick < done.until) ? done.text : null;
}

/** Without buildings the next one may take weeks to come, and there may be nothing to do until then. */
function Homeless({ done }: { done: string | null }) {
  return (
    <>
      <div className="player-homeless">
        {done ? <Badge tone="good">{done}</Badge> : <strong>{t('ui.startAgain.homeless')}</strong>}
        <span>{t('ui.startAgain.homelessDetail')}</span>
      </div>
      <StartAgain tone="primary" />
    </>
  );
}

/** What the player is doing, in the corner where no window goes. */
export function PlayerStatus() {
  // As text, so that it renders only when something in it changes.
  const doing = JSON.parse(useGameValue((state) => JSON.stringify(doingOf(state)))) as Status | null;
  const done = useDone();
  const homeless = useGameValue((state) => state.phase === 'running' && state.buildings.length === 0);
  const box = useRef<HTMLElement>(null);
  // The buttons go away: one with the task, the other with a new building.
  const kept = useKeptFocus(box, () => box.current);
  return (
    <section ref={box} className={doing || homeless ? 'player-status' : 'player-status idle'} aria-label={t('ui.player')} tabIndex={-1} {...kept}>
      <Icon name="workers" size={doing || homeless ? 40 : 28} />
      {doing ? <Doing {...doing} /> : homeless ? <Homeless done={done} /> : (
        <div className="player-free">
          {done && <Badge tone="good">{done}</Badge>}
          <strong>{t('ui.player.idle')}</strong>
        </div>
      )}
    </section>
  );
}
