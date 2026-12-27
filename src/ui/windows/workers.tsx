/** The team, and one person's details in the same window. `Person.tsx` holds the details. */
import { Activity, memo, type RefObject, useEffect, useRef, useState } from 'react';
import type { Department, GameState, Id, Task, Trait, Worker } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import { Badge, EmptyState, List, ListRow, Tabs } from '../clay/index.ts';
import { windowElementId } from '../frame/WindowFrame.tsx';
import { useGame, useGameAccess, useGameValue } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { type Doing, doing, type Duty, DutyBadge, Person, whatAndWhere } from './Person.tsx';
import { Skills, SkillsHead, TraitLine } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './workers.css';

/** Fewer than this fit on the screen, and filters would only be in the way. */
const FILTERS_FROM = 5;
/** Rows added per frame: a team of 100 at once would make the window late. */
const ROWS_PER_FRAME = 8;

/** What someone does without being told, in words; empty when nothing. */
export const handledBy = (departments: readonly Department[]): string =>
  DEPARTMENTS.filter((one) => departments.includes(one)).map((one) => t(`ui.department.${one}`)).join(', ');

const Row = memo(({ id, nameIndex, trait, duty, task, place, handles, onOpen, office, cleaning, maintenance }: {
  id: Id; nameIndex: number; trait: Trait | null; handles: string; onOpen(id: Id): void;
} & Doing & Record<Department, number>) => (
  <ListRow
    picture={<Portrait nameIndex={nameIndex} size={48} />} title={nameAt(peopleNames, nameIndex)} onSelect={() => onOpen(id)}
    detail={(
      <>
        <DutyBadge duty={duty} />
        {!handles && <Badge tone="warning">{t('ui.workers.noDepartment')}</Badge>}
        <span>{whatAndWhere({ duty, task, place })}</span>
        {handles && <span className="handles">{t('team.handles', { departments: handles })}</span>}
      </>
    )}
    end={<><Skills office={office} cleaning={cleaning} maintenance={maintenance} />{trait && <TraitLine trait={trait} nameIndex={nameIndex} />}</>}
  />
));

/** Whoever is not working now: to be sent somewhere, or not to be counted on. */
const RESTING = ['free', 'absent', 'off'] as const satisfies readonly Duty[];

/** What each task in hand is, without a look at the other 1,400. */
function takenTasks(state: GameState): ReadonlyMap<Id, Task> {
  const taken = new Map<Id, Task>();
  for (const task of state.tasks) if (task.assignee) taken.set(task.id, task);
  return taken;
}

function Team({ last }: { last: RefObject<Id | null> }) {
  const state = useGame();
  const { selectWorker } = useGameAccess();
  const [department, setDepartment] = useState<Department | 'all'>('all');
  const [duty, setDuty] = useState<(typeof RESTING)[number] | null>(null);
  const [room, setRoom] = useState(ROWS_PER_FRAME);
  const box = useRef<HTMLDivElement>(null);

  const tasks = takenTasks(state);
  const buildings = new Map(state.buildings.map((building) => [building.id, building]));
  const everyone = state.workers.map((worker) => ({ worker, now: doing(worker, tasks, buildings, state.tick) }));
  const filtered = everyone.length >= FILTERS_FROM;
  const inTab = (one: Department | 'all') => (one === 'all' ? everyone : everyone.filter(({ worker }) => worker.departments.includes(one)));
  const doingSo = (people: typeof everyone, one: Duty | null) => (one ? people.filter(({ now }) => now.duty === one) : people);
  const count = (one: Department | 'all') => doingSo(inTab(one), duty).length;
  const rows = filtered ? doingSo(inTab(department), duty) : everyone;

  useEffect(() => {
    if (room >= rows.length) return undefined;
    const frame = requestAnimationFrame(() => setRoom(room + ROWS_PER_FRAME));
    return () => cancelAnimationFrame(frame);
  }, [room, rows.length]);

  // Runs each time the team comes back: the focus returns to whoever was being looked at.
  useEffect(() => {
    const id = last.current;
    last.current = null;
    const active = document.activeElement;
    if (!id || !box.current || (active !== document.body && !box.current.closest('.window')?.contains(active))) return;
    const row = box.current.querySelectorAll<HTMLElement>('.clay-row button')[rows.findIndex(({ worker }) => worker.id === id)];
    (row ?? box.current.closest<HTMLElement>('.window'))?.focus();
  }, []);

  const list = (
    <>
      <div className="team-head">
        {filtered && (
          <div className="resting" role="group" aria-label={t('ui.workers.showOnly')}>
            {RESTING.map((one) => (
              <button key={one} type="button" className={one} aria-pressed={duty === one} onClick={() => setDuty(duty === one ? null : one)}>
                {t(`ui.workers.only.${one}`)}<span className="clay-count">{doingSo(inTab(department), one).length}</span>
              </button>
            ))}
          </div>
        )}
        <SkillsHead />
      </div>
      <List label={t('ui.workers.title')}>
        {rows.slice(0, room).map(({ worker, now }) => (
          <Row
            key={worker.id} id={worker.id} nameIndex={worker.nameIndex} trait={worker.trait} {...now}
            handles={handledBy(worker.departments)} onOpen={selectWorker} {...worker.stars}
          />
        ))}
      </List>
      {rows.length === 0 && (
        <p className="clay-note">
          {t('ui.workers.nobody')}{department !== 'all' && <> {t('ui.workers.nobodyElsewhere')}</>}
        </p>
      )}
    </>
  );
  return (
    <div ref={box}>
      {filtered ? (
        <Tabs
          label={t('ui.workers.title')} chosen={department} onChoose={setDepartment}
          tabs={[
            { id: 'all', label: t('ui.workers.everyone'), count: count('all') },
            ...DEPARTMENTS.map((one) => ({ id: one, label: t(`ui.department.${one}`), count: count(one) })),
          ]}
        >
          {list}
        </Tabs>
      ) : list}
    </div>
  );
}

function Content() {
  const { selectedWorkerId: id, selectWorker } = useGameAccess();
  const nobody = useGameValue((state) => state.workers.length === 0);
  const here = useGameValue((state) => state.workers.some((worker: Worker) => worker.id === id));
  /** Whose details were open last. */
  const last = useRef<Id | null>(null);

  useEffect(() => {
    if (here) last.current = id;
    else if (id) selectWorker(null);
  }, [here, id, selectWorker]);

  // With nobody left there is no row to go back to.
  useEffect(() => {
    if (!nobody || !last.current) return;
    last.current = null;
    if (document.activeElement === document.body) document.getElementById(windowElementId('workers'))?.focus();
  }, [nobody]);

  if (nobody) {
    return <EmptyState icon="workers" title={t('ui.workers.empty')}>{t('ui.workers.emptyDetail')}</EmptyState>;
  }
  return (
    <>
      {/* The team stays behind the details, at rest, with its filters and all its rows. */}
      <Activity mode={here ? 'hidden' : 'visible'}><Team last={last} /></Activity>
      {here && <Person key={id} id={id!} />}
    </>
  );
}

export const workers: WindowDef = {
  id: 'workers', title: 'ui.workers.title', icon: 'workers', roof: 'green',
  width: 760, height: 700, start: { x: 0, y: 0.1 }, Content,
};
