import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Id } from '../../contracts/types.ts';
import { useKeptFocus } from '../clay/index.ts';
import { SendSomeone } from './SendSomeone.tsx';
import { SendContext } from './TaskRow.tsx';

/**
 * Goes round all the task rows of a window. It asks who to send, and when the row with the focus goes
 * away it moves the focus to the next task that can be started. Render it on every change.
 */
export function TaskBoard({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState<Id | null>(null);
  /** The ids of the rows, as they were before the last change. */
  const order = useRef<string[]>([]);
  const rows = () => [...box.current!.querySelectorAll<HTMLElement>('[data-task]')];
  const parent = () => box.current?.closest<HTMLElement>('[role=dialog]');

  const kept = useKeptFocus(box, (gone) => {
    const row = gone.closest<HTMLElement>('[data-task]');
    if (!row) return parent();
    const which = [...row.querySelectorAll('button')].indexOf(gone as HTMLButtonElement);
    const after = new Set(order.current.slice(order.current.indexOf(row.dataset.task!) + 1));
    const useful = rows().filter((other) => other.querySelector('button')!.getAttribute('aria-disabled') !== 'true');
    const buttons = (useful.find((other) => after.has(other.dataset.task!)) ?? useful[0])?.querySelectorAll('button');
    return buttons?.[which] ?? buttons?.[0] ?? parent();
  });
  // After useKeptFocus, which still needs the old order.
  useEffect(() => { order.current = rows().map((row) => row.dataset.task!); });

  const asked = useRef(false);
  useEffect(() => {
    // The row that opened the question may be gone by the time it closes.
    if (asked.current && !sending && document.activeElement === document.body) parent()?.focus();
    asked.current = sending !== null;
  }, [sending]);

  return (
    <SendContext value={setSending}>
      <div ref={box} {...kept}>{children}</div>
      {sending && <SendSomeone taskId={sending} onClose={() => setSending(null)} />}
    </SendContext>
  );
}
