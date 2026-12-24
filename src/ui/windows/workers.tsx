import { memo } from 'react';
import type { Department, Id, Task, Worker } from '../../contracts/types.ts';
import { nameAt, t } from '../../copy/index.ts';
import { peopleNames } from '../../copy/names.ts';
import { EmptyState, List, ListRow } from '../clay/index.ts';
import { taskName } from '../format.ts';
import { useGame } from '../game.tsx';
import { Skills } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './workers.css';

function doing(worker: Worker, tasks: ReadonlyMap<Id, Task>): string {
  if (worker.absentToday) return t('ui.workers.absent');
  const task = worker.job && tasks.get(worker.job.taskId);
  if (!task) return t('ui.workers.free');
  return t(worker.job!.phase === 'travel' ? 'ui.workers.travelling' : 'ui.workers.working', { task: taskName(task) });
}

const Row = memo(({ name, status, office, cleaning, maintenance }: {
  name: string; status: string;
} & Record<Department, number>) => (
  <ListRow
    icon="workers" title={name}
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
          key={worker.id} name={nameAt(peopleNames, worker.nameIndex)} status={doing(worker, byId)} {...worker.stars}
        />
      ))}
    </List>
  );
}

export const workers: WindowDef = {
  id: 'workers', title: 'ui.workers.title', icon: 'workers', roof: 'green',
  width: 480, height: 620, start: { x: 0.1, y: 0.1 }, Content,
};
