import { useEffect, useRef, useState } from 'react';
import { SKILLS, TIME } from '../../config/balance.ts';
import type { GameEvent } from '../../contracts/api.ts';
import type { Department, GameState, TaskKind } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames, theBuilding } from '../../copy/names.ts';
import { skillProgress } from '../../rules/skills.ts';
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

function Doing({ task, where, travelling, progress, left, done, levelUp }: Status & { levelUp: string | null }) {
  return (
    <>
      <div className="player-task">
        <strong>{task}</strong>
        {levelUp ? <Badge tone="good">{levelUp}</Badge> : where && <span>{where}</span>}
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
const NEWS_TICKS = 40;

function doneText(kind: TaskKind, task: string): string {
  if (kind === 'proposal') return t('ui.player.proposalSent');
  return t(kind === 'issue' ? 'ui.player.solved' : 'ui.player.done', { task: midSentence(task) });
}

/** News belongs to its game: another company, or another saved game, comes with another town. */
interface News { text: string; town: GameState['town'] | null; until: number }
const NO_NEWS: News = { text: '', town: null, until: 0 };

const newsOf = (text: string, { town, tick }: GameState): News => ({ text, town, until: tick + NEWS_TICKS });

function useFresh({ text, town, until }: News): string | null {
  return useGameValue((state) => state.town === town && state.tick < until) ? text : null;
}

/**
 * What the player has just finished and the level just reached, each for a moment, and the department of the
 * last task that had one. Tasks are named while they last: the event comes when they are gone.
 */
function useNews() {
  const { store } = useGameAccess();
  const [done, setDone] = useState(NO_NEWS);
  const [levelUp, setLevelUp] = useState(NO_NEWS);
  const [last, setLast] = useState<{ town: GameState['town'] | null; department: Department | null }>({ town: null, department: null });
  useEffect(() => {
    let seen = { id: '', name: '' };
    const follow = () => {
      const { town, player, tasks } = store.getState();
      const task = player.job && tasks.find(({ id }) => id === player.job!.taskId);
      if (!task) return;
      seen = { id: task.id, name: taskName(task) };
      const { department } = task;
      if (department) {
        setLast((was) => (was.town === town && was.department === department ? was : { town, department }));
      }
    };
    const hear = (events: readonly GameEvent[]) => {
      const state = store.getState();
      for (const event of events) {
        if (event.type === 'skillUp') {
          setLevelUp(newsOf(t('player.levelUp', { department: t(`ui.department.${event.department}`), level: event.level }), state));
        }
        // A meeting has a screen of its own.
        if (event.type !== 'taskCompleted' || event.kind === 'meeting') continue;
        // A worker may finish what the player dropped.
        if (event.actorId !== state.player.id || event.taskId !== seen.id) continue;
        setDone(newsOf(doneText(event.kind, seen.name), state));
      }
    };
    follow();
    const stops = [store.subscribe(follow), store.onEvents(hear)];
    return () => { for (const stop of stops) stop(); };
  }, [store]);
  return {
    done: useFresh(done),
    levelUp: useFresh(levelUp),
    department: useGameValue((state) => (state.town === last.town ? last.department : null)),
  };
}

/** The player's face, the way to their sheet, with how far they are in the department at hand. */
function Picture({ department, size }: { department: Department | null; size: number }) {
  const { openWindow } = useGameAccess();
  const points = useGameValue((state) => (department ? state.player.skills[department] : 0));
  const { level, gained, needed } = skillProgress(points);
  const name = department && t(`ui.department.${department}`);
  // At the top the bar is full.
  const [value, max] = needed === null ? [1, 1] : [gained, needed];
  return (
    <button
      type="button" className="player-picture" onClick={() => openWindow('player')} title={t('player.title')}
      aria-label={name ? t('player.openSkill', { department: name, level, max: SKILLS.maxLevel }) : t('player.open')}
    >
      <Icon name="workers" size={size} />
      {name && (
        <>
          <span>{t('player.level', { level })}</span>
          <span className="player-skill" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
            <span style={{ width: `${100 * value / max}%` }} />
          </span>
        </>
      )}
    </button>
  );
}

/** Without buildings the next one may take weeks to come, and there may be nothing to do until then. */
function Homeless({ done, levelUp }: { done: string | null; levelUp: string | null }) {
  return (
    <>
      <div className="player-homeless">
        {done ? <Badge tone="good">{done}</Badge> : <strong>{t('ui.startAgain.homeless')}</strong>}
        {levelUp ? <Badge tone="good">{levelUp}</Badge> : <span>{t('ui.startAgain.homelessDetail')}</span>}
      </div>
      <StartAgain tone="primary" />
    </>
  );
}

/** What the player is doing, in the corner where no window goes. */
export function PlayerStatus() {
  // As text, so that it renders only when something in it changes.
  const doing = JSON.parse(useGameValue((state) => JSON.stringify(doingOf(state)))) as Status | null;
  const { done, levelUp, department } = useNews();
  const homeless = useGameValue((state) => state.phase === 'running' && state.buildings.length === 0);
  const box = useRef<HTMLElement>(null);
  // The buttons go away: one with the task, the other with a new building.
  const kept = useKeptFocus(box, () => box.current);
  return (
    <section ref={box} className="player-status" aria-label={t('ui.player')} tabIndex={-1} {...kept}>
      <Picture department={department} size={doing || homeless ? 40 : 36} />
      {doing ? <Doing {...doing} levelUp={levelUp} /> : homeless ? <Homeless done={done} levelUp={levelUp} /> : (
        <div className="player-free">
          {levelUp && <Badge tone="good">{levelUp}</Badge>}
          {done && <Badge tone="good">{done}</Badge>}
          <strong>{t('ui.player.idle')}</strong>
        </div>
      )}
      {/* Always here and said nowhere else, so that a screen reader hears a new level once. */}
      <span className="player-heard" role="log">{levelUp}</span>
    </section>
  );
}
