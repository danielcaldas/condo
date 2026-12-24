import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MOMENT, useStill } from './useStill.ts';

interface Item { id: string; busy?: boolean }
const list = (from: number, to: number): Item[] => Array.from({ length: to - from }, (_, i) => ({ id: `t${from + i}` }));

/** The rows are 100 px high and 5 of them are in view, unless scrolled. */
const HEIGHT = 100;
const VIEW = 500;
let scrolled = 0;

/** A row that is gone has no button, and a busy one a button that does nothing. */
function Rows({ now, onOpen }: { now: Item[]; onOpen(id: string): void }) {
  const { rows, still } = useStill(now);
  const live = new Map(now.map((item) => [item.id, item]));
  return (
    <div className="window-body" data-testid="view">
      <div data-testid="box" {...still}>
        <ul>
          {rows.map(({ id }) => (
            <li key={id} data-id={id}>
              {live.has(id) && <button type="button" aria-disabled={live.get(id)!.busy ?? false} onClick={() => onOpen(id)}>{id}</button>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const rowsNow = () => [...document.querySelectorAll('li')];

beforeEach(() => {
  scrolled = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    const row = rowsNow().indexOf(this as HTMLLIElement);
    return row < 0 ? new DOMRect(0, 0, 100, VIEW) : new DOMRect(0, row * HEIGHT - scrolled, 100, HEIGHT);
  });
  document.elementFromPoint = (_, y) => (y < VIEW && rowsNow()[Math.floor((y + scrolled) / HEIGHT)]) || null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document as Partial<Document>).elementFromPoint;
});

function setUp(first: Item[]) {
  const onOpen = vi.fn<(id: string) => void>();
  const { rerender } = render(<Rows now={first} onOpen={onOpen} />);
  const ids = () => rowsNow().map(({ dataset }) => dataset.id);
  const at = (y: number) => document.elementFromPoint(50, y) ?? screen.getByTestId('box');
  return {
    onOpen, ids,
    show: (now: Item[]) => rerender(<Rows now={now} onOpen={onOpen} />),
    point: (y: number) => fireEvent.pointerMove(at(y), { clientX: 50, clientY: y }),
    leave: () => fireEvent.pointerLeave(screen.getByTestId('box'), { clientX: 500, clientY: 0 }),
    /** With the mouse, on what is there now. */
    click: (y: number) => fireEvent.click(at(y).querySelector('button')!, { detail: 1, clientX: 50, clientY: y }),
    wait: (ms: number) => act(() => { vi.advanceTimersByTime(ms); }),
  };
}

it('follows the list while no pointer is on it', () => {
  const { show, ids } = setUp(list(0, 3));
  show(list(1, 5).reverse());
  expect(ids()).toEqual(['t4', 't3', 't2', 't1']);
});

it('remembers rows while the pointer is on them, over many changes', () => {
  const { point, leave, show, ids } = setUp(list(0, 2));
  point(50);
  show(list(1, 3));
  show(list(2, 4));
  expect(ids()).toEqual(['t0', 't1', 't2', 't3']);
  leave();
  expect(ids()).toEqual(['t2', 't3']);
});

it('stops adding at 100 rows, but never cuts a longer list short', () => {
  const { point, leave, show, ids } = setUp(list(0, 30));
  scrolled = 9_500;
  point(50);
  for (let done = 10; done <= 90; done += 10) show(list(done, done + 30));
  expect(ids()).toEqual(list(0, 100).map(({ id }) => id));
  leave();
  show(list(0, 150));
  point(60);
  show(list(0, 160));
  expect(ids()).toHaveLength(160);
});

it('lets go once the pointer has rested for four seconds, and holds again when it moves', () => {
  const { point, show, ids, wait } = setUp(list(0, 5));
  point(50);
  wait(3_000);
  show(list(1, 6));
  point(51);
  wait(3_999);
  expect(ids()).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
  wait(1);
  expect(ids()).toEqual(['t1', 't2', 't3', 't4', 't5']);
  show(list(2, 6));
  expect(ids()).toEqual(['t2', 't3', 't4', 't5']);
  point(52);
  show(list(3, 6));
  expect(ids()).toEqual(['t2', 't3', 't4', 't5']);
});

it('counts the wheel as moving', () => {
  const { point, show, ids, wait } = setUp(list(0, 5));
  point(50);
  wait(3_000);
  fireEvent.wheel(screen.getByTestId('box'));
  wait(3_000);
  show(list(1, 5));
  expect(ids()).toHaveLength(5);
  wait(1_000);
  expect(ids()).toHaveLength(4);
});

it('does not take a list that moved for a pointer that moved', () => {
  const { point, show, ids, wait } = setUp(list(0, 5));
  point(50);
  wait(3_000);
  point(50);
  wait(1_000);
  point(50);
  show(list(1, 5));
  expect(ids()).toEqual(['t1', 't2', 't3', 't4']);
});

it('lets go as soon as nothing in view can be clicked', () => {
  const { point, show, ids } = setUp(list(0, 8));
  point(50);
  show(list(4, 9));
  // The fifth is still there.
  expect(ids()).toEqual(list(0, 9).map(({ id }) => id));
  show([{ id: 't4', busy: true }, ...list(5, 9)]);
  expect(ids()).toEqual(['t4', 't5', 't6', 't7', 't8']);
});

it('does not count what is left above the view', () => {
  const { point, show, ids } = setUp(list(0, 10));
  scrolled = 500;
  point(50);
  show(list(0, 5));
  expect(ids()).toHaveLength(5);
});

it('ignores a click just after another row came under the pointer', () => {
  const { point, show, click, wait, onOpen } = setUp(list(0, 5));
  point(50);
  show(list(1, 5));
  wait(4_000);
  click(50);
  // Nor does a trembling hand make it safe.
  point(51);
  wait(MOMENT - 1);
  click(51);
  expect(onOpen).not.toHaveBeenCalled();
  wait(1);
  click(51);
  expect(onOpen.mock.calls).toEqual([['t1']]);
});

it('ignores a click when the list grew under the pointer', () => {
  const { point, show, click, wait, onOpen } = setUp(list(0, 5));
  const box = screen.getByTestId('box');
  const here = { clientX: 50, clientY: 450 };
  point(450);
  wait(4_000);
  show(list(0, 4));
  fireEvent.pointerLeave(box, here);
  wait(MOMENT);
  show(list(0, 5));
  fireEvent.pointerEnter(rowsNow()[4]!, here);
  click(450);
  expect(onOpen).not.toHaveBeenCalled();
  wait(MOMENT);
  click(450);
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('takes a click at once on a row the player went to, scrolled to, or that stayed', () => {
  const { point, show, click, wait, onOpen } = setUp(list(0, 10));
  point(150);
  show(list(1, 10));
  wait(4_000);
  point(350);
  click(350);
  expect(onOpen).toHaveBeenLastCalledWith('t4');
  scrolled = 200;
  fireEvent.scroll(screen.getByTestId('view'));
  show(list(1, 11));
  // The browser tells of the new row under a pointer at rest.
  point(350);
  click(350);
  expect(onOpen).toHaveBeenLastCalledWith('t6');
  wait(4_000);
  show(list(1, 9));
  click(350);
  expect(onOpen).toHaveBeenCalledTimes(3);
});

it('ignores a key just after the focus was moved on for the player, and not after Tab', () => {
  const { show, wait, onOpen } = setUp(list(0, 3));
  const press = (id: string) => fireEvent.click(screen.getByRole('button', { name: id }), { detail: 0 });
  const focus = (id: string) => act(() => screen.getByRole('button', { name: id }).focus());
  focus('t0');
  press('t0');
  focus('t1');
  press('t1');
  expect(onOpen).toHaveBeenCalledTimes(2);
  show(list(2, 3));
  focus('t2');
  press('t2');
  expect(onOpen).toHaveBeenCalledTimes(2);
  wait(MOMENT);
  press('t2');
  expect(onOpen).toHaveBeenLastCalledWith('t2');
  // Back from elsewhere: the player chose this one, whatever happened meanwhile.
  act(() => screen.getByRole('button', { name: 't2' }).blur());
  show(list(3, 5));
  focus('t4');
  press('t4');
  expect(onOpen).toHaveBeenLastCalledWith('t4');
});
