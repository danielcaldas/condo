import { memo } from 'react';
import type { Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { isOverdue } from '../../rules/time.ts';
import { Badge, type IconName, ListRow } from '../clay/index.ts';
import { dueText, taskName } from '../format.ts';
import { CommandButton } from '../game.tsx';

const ICONS: Record<Task['kind'], IconName> = {
  bill: 'coin', email: 'inbox', cleaning: 'broom', issue: 'tools', proposal: 'proposals',
  majorRepair: 'tools', inspection: 'buildings', meeting: 'workers',
};

/** Plain props only, so that a row renders again only when what it shows has changed. */
export const TaskRow = memo(({ id, kind, name, place, due, late, taken }: {
  id: string; kind: Task['kind']; name: string; place: string; due: string; late: boolean; taken: boolean;
}) => (
  <ListRow
    icon={ICONS[kind]} title={name} detail={<>{place}<Badge tone={late ? 'bad' : 'neutral'}>{due}</Badge></>}
    end={(
      <CommandButton small tone="primary" disabled={taken} label={`${t('ui.start')}: ${name}, ${place}`} command={{ type: 'startTask', taskId: id }}>
        {t('ui.start')}
      </CommandButton>
    )}
  />
));

export function taskRowProps(task: Task, tick: number, place = '') {
  return {
    id: task.id, kind: task.kind, name: taskName(task), place, due: dueText(task, tick),
    late: isOverdue(task, tick), taken: task.assignee !== null || task.blockedBy !== null,
  };
}
