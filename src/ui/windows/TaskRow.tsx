import { createContext, memo, use } from 'react';
import type { Id, Task } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { Badge, Button, Icon, type IconName, ListRow, ProgressBar } from '../clay/index.ts';
import { CommandButton, useGameAccess } from '../game.tsx';
import { Portrait } from '../pictures/index.ts';
import type { TaskRowProps } from './taskFacts.ts';
import './TaskRow.css';

/** An issue has the icon of what broke, as on the map. */
const ICONS: Record<Task['kind'], IconName> = {
  bill: 'coin', email: 'inbox', cleaning: 'broom', issue: 'tools', proposal: 'proposals',
  majorRepair: 'tools', inspection: 'buildings', meeting: 'workers',
};

/** Asks who to send to a task. Filled in by TaskBoard. */
export const SendContext = createContext<(taskId: Id) => void>(() => {});

/** Same height with or without the second line: a row that grew would push the others from under the pointer. */
export function TwoLines({ main, detail }: { main: string; detail?: string | false | undefined }) {
  return <span className="task-button"><span>{main}</span><small>{detail}</small></span>;
}

const spaceOf = ({ playerOnly }: TaskRowProps) => (playerOnly ? 'task-actions alone' : 'task-actions');

/** A person's window, on their details. */
export function useOpenPerson(): (workerId: Id) => void {
  const { selectWorker, openWindow } = useGameAccess();
  return (workerId) => {
    selectWorker(workerId);
    openWindow('workers');
  };
}

/**
 * Who has it, in the place and at the size of the two buttons. The player's own is no button: it is
 * where TaskBoard leaves the keyboard after "Tratar", so that another Enter does nothing.
 */
function TakenBy({ id, name, task, whoId, whoNameIndex }: {
  id: Id; name: string; task: string; whoId: Id | null; whoNameIndex: number | null;
}) {
  const openPerson = useOpenPerson();
  if (whoId === null) {
    return (
      <span
        className="task-who" role="group" aria-label={t('help.task.mine', { task })} tabIndex={-1} data-mine={id}
        // Space would scroll the window, and the row away from under the eyes.
        onKeyDown={(event) => { if (event.key === ' ') event.preventDefault(); }}
      >
        <Icon name="workers" size={32} />{t('ui.task.you')}
      </span>
    );
  }
  return (
    <Button small label={t('help.task.open', { who: name, task })} onClick={() => openPerson(whoId)}>
      <span className="task-who"><Portrait nameIndex={whoNameIndex!} size={40} /><span>{name}</span></span>
    </Button>
  );
}

function Actions(row: TaskRowProps) {
  const openSend = use(SendContext);
  const { building, startName, dropping, who, whoId, whoNameIndex } = row;
  // Its own element: the two buttons leave together with their `data-task`, and whoever had the focus moves on.
  if (who !== null) {
    return (
      <div key="taken" className={`${spaceOf(row)} taken`}>
        <TakenBy id={row.id} name={who} task={row.name} whoId={whoId} whoNameIndex={whoNameIndex} />
      </div>
    );
  }
  const target = building ? `${startName}, ${building}` : startName;
  const switching = dropping !== null;
  const travelling = row.droppingPhase === 'travel';
  const start = switching ? t(travelling ? 'ui.start.turnFrom' : 'ui.start.loseFrom', { task: dropping }) : t('ui.start');
  return (
    <div key="free" className={spaceOf(row)} data-task={row.id}>
      <CommandButton small tone="primary" label={`${start}: ${target}`} command={{ type: 'startTask', taskId: row.startId }}>
        <TwoLines main={t(row.waiting ? 'ui.start.first' : 'ui.start')} detail={switching && t(travelling ? 'ui.start.turn' : 'ui.start.lose')} />
      </CommandButton>
      {!row.playerOnly && (
        <Button small title={t('ui.send')} label={`${t('ui.send')}: ${target}`} onClick={() => openSend(row.startId)}>
          <span className="task-send"><Icon name="workers" size={24} />{t('ui.send.go')}</span>
        </Button>
      )}
    </div>
  );
}

/**
 * Plain props only, so that a row renders again only when what it shows has changed. A row that is
 * `gone` only keeps its place and says why: the task is no more, but the pointer is on the list. What it said is hidden
 * and not removed, so that it stays exactly as high.
 */
export const TaskRow = memo(({ gone = null, ...row }: TaskRowProps & { gone?: string | null }) => {
  const { building, startName, who } = row;
  const doing = who === null ? undefined : t(row.phase === 'travel' ? 'ui.task.travelling' : 'ui.task.working', { who });
  // Next to a building's name there is only room for what matters now.
  const daily = building && !row.late && !row.urgent ? null : row.daily;
  return (
    <ListRow
      icon={row.issue ?? ICONS[row.kind]} title={row.name}
      detail={(
        <>
          <span className={`task-badges${row.urgent ? ' urgent' : ''}${gone ? ' gone' : ''}`}>
            {row.severe && <Badge tone="bad">{t('ui.task.severe')}</Badge>}
            {row.promised && <Badge tone="warning">{t('ui.task.promised')}</Badge>}
            {row.lateToo && row.tone !== 'bad' && <Badge tone="bad">{row.lateToo}</Badge>}
            <Badge tone={row.tone}>{row.due}</Badge>
            {row.commission && <Badge tone="good">{row.commission}</Badge>}
            {gone && <span className="task-gone"><Badge tone={gone === t('ui.task.gone') ? 'good' : 'neutral'}>{gone}</Badge></span>}
          </span>
          {row.waiting && <strong className="task-line">{t('ui.task.waiting', { task: startName })}</strong>}
          {row.missed && <span className="task-line">{row.missed}</span>}
          {(building || daily) && (
            <span className="task-line task-place">
              {building && <span className="task-building">{building}</span>}
              {daily && <span className={row.late ? 'task-late' : undefined}>{daily}</span>}
            </span>
          )}
          {doing ? (
            <span className="task-line task-doing">
              {doing}<ProgressBar label={t('ui.task.progress', { task: startName })} value={row.progress} />
            </span>
          ) : <span className="task-line">{row.times}</span>}
        </>
      )}
      end={gone ? <div className={spaceOf(row)} /> : <Actions {...row} />}
    />
  );
});
