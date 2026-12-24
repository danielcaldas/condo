import { memo } from 'react';
import type { Department, Id, Task, Worker } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { EmptyState, List, ListRow } from '../clay/index.ts';
import { taskName } from '../format.ts';
import { useGame } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import { Skills } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './workers.css';

function doing(worker: Worker, tasks: ReadonlyMap<Id, Task>): string {
  if (worker.absentToday) return t('ui.workers.absent');
  const task = worker.job && tasks.get(worker.job.taskId);
  if (!task) return t('ui.workers.free');
  return t(worker.job!.phase === 'travel' ? 'ui.workers.travelling' : 'ui.workers.working', { task: taskName(task) });
}

const Row = memo(({ nameIndex, status, office, cleaning, maintenance }: {
  nameIndex: number; status: string;
} & Record<Department, number>) => (
  <ListRow
    picture={<Portrait nameIndex={nameIndex} size={60} />} title={nameAt(peopleNames, nameIndex)}
    detail={<>{status}<Skills office={office} cleaning={cleaning} maintenance={maintenance} /></>}
  />
));

function Content() {
  const { workers: team, tasks } = useGame();
  if (!team.length) {
    return <EmptyState icon="workers" title={t('ui.workers.empty')}>{t('ui.workers.emptyDetail')}</EmptyState>;
  }
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return (
    <List label={t('ui.workers.title')}>
      {team.map((worker) => (
        <Row
          key={worker.id} nameIndex={worker.nameIndex} status={doing(worker, byId)} {...worker.stars}
        />
      ))}
    </List>
  );
}

export const workers: WindowDef = {
  id: 'workers', title: 'ui.workers.title', icon: 'workers', roof: 'green',
  width: 480, height: 620, start: { x: 0.1, y: 0.1 }, Content,
};
