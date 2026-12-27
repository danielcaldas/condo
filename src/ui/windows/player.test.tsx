import { screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SKILLS } from '../../config/balance.ts';
import { t } from '../../copy/index.ts';
import { renderUi } from '../testing/render.tsx';

const original = structuredClone(SKILLS.levels);
const levelOf = (level: number) => t('player.levelOf', { level, max: 5 });
const next = (points: number, level: number) => t('player.next', { points, level });
const returns = (percent: string) => t('player.returns', { percent });
afterEach(() => { Object.assign(SKILLS.levels, structuredClone(original)); });

async function openSheet(skills: { office: number; cleaning: number; maintenance: number }) {
  const ui = renderUi();
  ui.change((state) => { state.player.skills = skills; });
  await ui.user.click(screen.getByRole('button', { name: /^Ver a tua ficha/ }));
  const sheet = screen.getByRole('dialog', { name: 'A tua ficha' });
  const part = (department: 'office' | 'cleaning' | 'maintenance') =>
    within(sheet).getByRole('group', { name: t(`ui.department.${department}`) });
  const bar = (department: 'office' | 'cleaning' | 'maintenance') => within(part(department)).getByRole('progressbar');
  return { ...ui, sheet, part, bar };
}

it('shows level, bar and the points to the next level for each department', async () => {
  const { part, bar } = await openSheet({ office: 0, cleaning: 11, maintenance: 700 });
  expect(part('office')).toHaveTextContent(levelOf(1));
  expect(part('office')).toHaveTextContent(next(12, 2));
  expect(bar('office')).toHaveAttribute('aria-valuenow', '0');
  expect(bar('office')).toHaveAttribute('aria-valuemax', '12');
  expect(part('cleaning')).toHaveTextContent(t('player.nextOne', { level: 2 }));
  expect(bar('cleaning')).toHaveAttribute('aria-valuenow', '11');
  expect(part('maintenance')).toHaveTextContent(levelOf(5));
  expect(part('maintenance')).toHaveTextContent(t('player.top'));
  expect(bar('maintenance')).toHaveAttribute('aria-valuenow', bar('maintenance').getAttribute('aria-valuemax')!);
});

it('starts level 2 at 12 points, and follows the game while open', async () => {
  const { part, change } = await openSheet({ office: 12, cleaning: 0, maintenance: 0 });
  expect(part('office')).toHaveTextContent(levelOf(2));
  expect(part('office')).toHaveTextContent(next(68, 3));
  change((state) => { state.player.skills.office = 80; });
  expect(part('office')).toHaveTextContent(levelOf(3));
});

it('says what a level is worth, against level 3, from the balance', async () => {
  SKILLS.levels[1] = { fromPoints: 0, timeFactor: 1.5, returnChance: 0.3 };
  SKILLS.levels[2] = { fromPoints: 20, timeFactor: 1.5, returnChance: 0.3 };
  SKILLS.levels[3] = { fromPoints: 80, timeFactor: 1.2, returnChance: 0.2 };
  SKILLS.levels[5] = { fromPoints: 700, timeFactor: 0.9, returnChance: 0.04 };
  const { part } = await openSheet({ office: 0, cleaning: 80, maintenance: 700 });
  // 1.5 against 1.2 is a quarter more; 0.9 against 1.2 is a quarter less.
  expect(part('office')).toHaveTextContent(t('player.slower', { percent: '25%', level: 3 }));
  expect(part('office')).toHaveTextContent(next(20, 2));
  expect(part('cleaning')).toHaveTextContent(t('player.same', { level: 3 }));
  expect(part('maintenance')).toHaveTextContent(t('player.faster', { percent: '25%', level: 3 }));
  expect(part('maintenance')).toHaveTextContent(returns('4%'));
});

it('speaks of repairs that return only in maintenance', async () => {
  const { sheet, part } = await openSheet({ office: 80, cleaning: 80, maintenance: 80 });
  expect(part('maintenance')).toHaveTextContent(returns('10%'));
  expect(part('office')).not.toHaveTextContent(returns('10%'));
  expect(part('cleaning')).not.toHaveTextContent(returns('10%'));
  expect(sheet).toHaveTextContent(t('player.grow'));
});

it('has a program in the computer only while it is open', async () => {
  const { user, sheet } = await openSheet({ office: 0, cleaning: 0, maintenance: 0 });
  await user.click(screen.getByRole('button', { name: t('ui.computer') }));
  const programs = () => within(screen.getByRole('navigation', { name: t('ui.programs') })).getAllByRole('button').map((b) => b.dataset.program);
  expect(programs().at(-1)).toBe('player');
  await user.click(within(sheet).getByRole('button', { name: t('ui.closeWindow', { window: 'A tua ficha' }) }));
  expect(programs()).not.toContain('player');
  expect(programs()).toHaveLength(7);
});

it('goes after the other programs, in the order it was opened beside the building', async () => {
  const ui = renderUi();
  const building = ui.store.getState().buildings[0]!;
  await ui.user.click(screen.getByRole('button', { name: t('ui.computer') }));
  await ui.user.click(screen.getByRole('button', { name: /^Ver a tua ficha/ }));
  ui.clickOnMap(building.id);
  const programs = () => within(screen.getByRole('navigation', { name: t('ui.programs') })).getAllByRole('button').map((b) => b.dataset.program);
  expect(programs().slice(7)).toEqual(['player', 'building']);
});
