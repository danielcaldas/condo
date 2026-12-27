/**
 * The employees and what each is doing, over the map: a pill each while the team is small and the screen
 * wide, and one with the totals otherwise. An open window goes in front.
 */
import { memo, useSyncExternalStore } from 'react';
import { TIME } from '../../config/balance.ts';
import type { GameState, Id, Task } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { Icon, ProgressBar } from '../clay/index.ts';
import { useGame, useGameAccess, useGameValue } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { doing, type Duty, whatAndWhere } from '../windows/Person.tsx';
import './TeamStatus.css';

/** From this many employees there is one pill for the whole team. */
const TOTALS_FROM = 5;
/** Narrower than this, as with 150 % zoom, there is no room for a pill each. */
const WIDE_FROM = 1280;

function watchSize(listener: () => void): () => void {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

function useOpenTeam(): (id: Id | null) => void {
  const { selectWorker, openWindow } = useGameAccess();
  return (id) => {
    selectWorker(id);
    openWindow('workers');
  };
}

const Pill = memo(({ id, nameIndex, duty, task, place, travelling, progress, left }: {
  id: Id; nameIndex: number; duty: Duty; task: string; place: string; travelling: boolean; progress: number | null; left: number;
}) => {
  const open = useOpenTeam();
  const name = nameAt(peopleNames, nameIndex);
  const what = duty === 'absent' || duty === 'off' ? t(`ui.workers.${duty}`) : whatAndWhere({ duty, task, place });
  return (
    <button type="button" className="team-pill" aria-label={t('team.open', { name, what })} onClick={() => open(id)}>
      <Portrait nameIndex={nameIndex} size={32} />
      <span className="team-text">
        <strong>{name}</strong>
        <span>{what}</span>
      </span>
      {progress !== null && (
        <span className="team-progress">
          <ProgressBar label={task} value={progress} tone={travelling ? 'warning' : 'good'} />
          <span>{t('team.seconds', { seconds: left })}</span>
        </span>
      )}
    </button>
  );
});

function Pills() {
  const state = useGame();
  const tasks = new Map<Id, Task>(state.tasks.filter(({ assignee }) => assignee).map((task) => [task.id, task]));
  const buildings = new Map(state.buildings.map((building) => [building.id, building]));
  return state.workers.map((worker) => {
    const now = doing(worker, tasks, buildings, state.tick);
    const job = now.duty === 'busy' ? worker.job! : null;
    return (
      <Pill
        key={worker.id} id={worker.id} nameIndex={worker.nameIndex} {...now} travelling={job?.phase === 'travel'}
        progress={job && Math.floor(100 * job.elapsedTicks / job.totalTicks)}
        left={job ? Math.ceil((job.totalTicks - job.elapsedTicks) / TIME.ticksPerSecond) : 0}
      />
    );
  });
}

const NOTHING_KNOWN = new Map<never, never>();

/** As text, so that it renders only when a number changes. */
function totalsOf({ workers, tick }: GameState): string {
  const count = { free: 0, travelling: 0, working: 0, absent: 0, off: 0 };
  for (const worker of workers) {
    if (worker.job) count[worker.job.phase === 'travel' ? 'travelling' : 'working'] += 1;
    else {
      const { duty } = doing(worker, NOTHING_KNOWN, NOTHING_KNOWN, tick);
      count[duty as 'free' | 'absent' | 'off'] += 1;
    }
  }
  return (['free', 'travelling', 'working', 'absent', 'off'] as const)
    .filter((one) => count[one] > 0)
    .map((one) => t((one === 'free' || one === 'absent') && count[one] === 1 ? `team.${one}.one` : `team.${one}`, { count: count[one] }))
    .join(', ');
}

function Totals() {
  const totals = useGameValue(totalsOf);
  const open = useOpenTeam();
  return (
    <button type="button" className="team-pill totals" aria-label={t('team.openAll', { totals })} onClick={() => open(null)}>
      <Icon name="workers" size={28} />
      <strong>{totals}</strong>
    </button>
  );
}

export function TeamStatus() {
  const wide = useSyncExternalStore(watchSize, () => window.innerWidth >= WIDE_FROM);
  const shows = useGameValue((state) => {
    if (state.phase !== 'running' || state.meeting || state.workers.length === 0) return null;
    return wide && state.workers.length < TOTALS_FROM ? 'pills' : 'totals';
  });
  if (!shows) return null;
  return (
    <section className="team-status" aria-label={t('team.label')}>
      {shows === 'pills' ? <Pills /> : <Totals />}
    </section>
  );
}
