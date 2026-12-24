import { useRef } from 'react';
import { TIME } from '../../config/balance.ts';
import type { GameState } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { Icon, ProgressBar, useKeptFocus } from '../clay/index.ts';
import { buildingName, taskName } from '../format.ts';
import { CommandButton, useGameValue } from '../game.tsx';
import './PlayerStatus.css';

interface Status { task: string; where: string; travelling: boolean; progress: number; left: number; done: number }

function doingOf({ player, tasks, buildings }: GameState): Status | null {
  const { job } = player;
  const task = job && tasks.find(({ id }) => id === job.taskId);
  if (!task) return null;
  const building = buildings.find(({ id }) => id === task.buildingId);
  const name = building ? buildingName(building) : '';
  return {
    task: taskName(task),
    where: task.place === 'site' || !name ? name : t('ui.player.shop', { building: name }),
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

/** What the player is doing, in the corner where no window goes. */
export function PlayerStatus() {
  // As text, so that it renders only when something in it changes.
  const doing = JSON.parse(useGameValue((state) => JSON.stringify(doingOf(state)))) as Status | null;
  const box = useRef<HTMLElement>(null);
  // The button goes away with the task.
  const kept = useKeptFocus(box, () => box.current);
  return (
    <section ref={box} className={doing ? 'player-status' : 'player-status idle'} aria-label={t('ui.player')} tabIndex={-1} {...kept}>
      <Icon name="workers" size={doing ? 40 : 28} />
      {doing ? <Doing {...doing} /> : <strong>{t('ui.player.idle')}</strong>}
    </section>
  );
}
