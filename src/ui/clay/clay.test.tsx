import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { IssueType } from '../../contracts/types.ts';
import { Button, ClayRoot, ConfirmDialog, Hint, Icon, MoneyField, NumberField, Stars, Switch, Tabs } from './index.ts';
import { formatNumber, parseNumber } from './number.ts';

const show = (children: ReactNode) => {
  render(<ClayRoot>{children}</ClayRoot>);
  return userEvent.setup();
};

describe('parseNumber', () => {
  it.each([
    ['120,50', 120.5], ['120.5', 120.5], ['1.234,50', 1234.5], ['1.234', 1234], ['1 234,5 \u20ac', 1234.5],
    ['12\u00a0345', 12_345], ['-3', -3], ['0,005', 0.01],
    ['', null], ['abc', null], ['1,2,3', null], ['12,', null], ['1.23.4', null],
  ])('reads %j as %j', (text, value) => {
    expect(parseNumber(text, 2)).toBe(value);
  });

  it('reads back what it shows', () => {
    expect(parseNumber(formatNumber(1_234_567.89, 2), 2)).toBe(1_234_567.89);
  });
});

describe('NumberField while the game has not answered yet', () => {
  function setup(disabled = false) {
    const onChange = vi.fn<(value: number) => void>();
    const field = (value: number, off = disabled) => (
      <ClayRoot>
        <NumberField label="Price" value={value} step={5} disabled={off} onChange={onChange} />
      </ClayRoot>
    );
    const { rerender } = render(field(100));
    return {
      user: userEvent.setup(), onChange, input: screen.getByRole('textbox'), more: screen.getByRole('button', { name: 'Aumentar Price' }),
      answer: (value: number, off?: boolean) => rerender(field(value, off)),
    };
  }

  it('steps from what was sent last, then from the answer', async () => {
    const { user, onChange, input, more, answer } = setup();
    await user.clear(input);
    await user.type(input, '200');
    await user.click(more);
    await user.click(more);
    answer(150);
    await user.click(more);
    expect(onChange.mock.calls).toEqual([[200], [205], [210], [155]]);
  });

  it('can take a sent value back', async () => {
    const { user, onChange, input, more } = setup();
    await user.click(more);
    await user.clear(input);
    await user.type(input, '100{Enter}');
    expect(onChange.mock.calls).toEqual([[105], [100]]);
  });

  it('forgets what it sent once the value has changed, even when it comes back', async () => {
    const { user, onChange, more, answer } = setup();
    await user.click(more);
    answer(105);
    answer(100);
    await user.click(more);
    expect(onChange.mock.calls).toEqual([[105], [105]]);
  });

  it('sends a refused value again when it is typed again, but not the value it already has', async () => {
    const { user, onChange, input } = setup();
    for (const typed of ['50', '50', '100', '100']) {
      await user.clear(input);
      await user.type(input, `${typed}{Enter}`);
    }
    // The first 100 takes the 50 back, the second changes nothing.
    expect(onChange.mock.calls).toEqual([[50], [50], [100]]);
  });

  it('stops its buttons at the limit of what was sent', async () => {
    const onChange = vi.fn();
    const user = show(<NumberField label="Price" value={95} step={5} min={90} max={100} onChange={onChange} />);
    const [less, more] = ['Diminuir Price', 'Aumentar Price'].map((name) => screen.getByRole('button', { name })) as [HTMLElement, HTMLElement];
    await user.click(more);
    expect(more).toHaveAttribute('aria-disabled', 'true');
    await user.click(more);
    await user.click(less);
    await user.click(less);
    expect(less).toHaveAttribute('aria-disabled', 'true');
    expect(more).toHaveAttribute('aria-disabled', 'false');
    expect(onChange.mock.calls).toEqual([[100], [95], [90]]);
  });

  it('keeps the typed text and sends nothing while disabled', async () => {
    const { user, onChange, input, more, answer } = setup();
    await user.clear(input);
    await user.type(input, '200');
    answer(100, true);
    await user.click(more);
    await user.click(screen.getByRole('button', { name: 'Diminuir Price' }));
    await user.click(input);
    await user.keyboard('{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveValue('200');
  });

  it('gives up a draft on Escape, and only then leaves the key to the window', async () => {
    const { user, onChange, input } = setup();
    const prevented: boolean[] = [];
    const listener = (event: KeyboardEvent) => { if (event.key === 'Escape') prevented.push(event.defaultPrevented); };
    document.addEventListener('keydown', listener);
    await user.type(input, '9{Escape}');
    expect(input).toHaveValue('100');
    await user.keyboard('{Escape}');
    document.removeEventListener('keydown', listener);
    expect(prevented).toEqual([true, false]);
    await user.tab();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('MoneyField', () => {
  function setup() {
    const onChange = vi.fn<(cents: number) => void>();
    function Field() {
      const [cents, setCents] = useState(10_000);
      return <MoneyField label="Fee" valueCents={cents} maxCents={50_000} onChange={(next) => { onChange(next); setCents(next); }} />;
    }
    return { user: show(<Field />), onChange, input: screen.getByRole('textbox', { name: 'Fee' }) };
  }

  it('gives cents on Enter and on leaving, and steps with the buttons', async () => {
    const { user, onChange, input } = setup();
    await user.clear(input);
    await user.type(input, '120,5{Enter}');
    expect(input).toHaveValue('120,50');
    await user.clear(input);
    await user.type(input, '80');
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Aumentar Fee' }));
    expect(onChange.mock.calls).toEqual([[12_050], [8_000], [8_500]]);
  });

  it('gives whole cents', async () => {
    const { user, onChange, input } = setup();
    await user.clear(input);
    // 1.1 * 100 is 110.00000000000001 in floating point.
    await user.type(input, '1,10{Enter}');
    expect(onChange.mock.calls).toEqual([[110]]);
  });

  it('explains a bad value and does not send it', async () => {
    const { user, onChange, input } = setup();
    await user.clear(input);
    await user.type(input, 'lots{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('120,50');
    await user.clear(input);
    await user.type(input, '500,01{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('500,00');
    expect(input).toBeInvalid();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).toBeValid();
    expect(onChange).not.toHaveBeenCalled();
  });
});

it('NumberField stops at its limits', async () => {
  const onChange = vi.fn();
  const user = show(<NumberField label="Price" value={95} step={10} max={100} onChange={onChange} />);
  await user.click(screen.getByRole('button', { name: 'Aumentar Price' }));
  expect(onChange.mock.calls).toEqual([[100]]);
});

it('Tabs move with the arrow keys and wrap around', async () => {
  function Example() {
    const [chosen, setChosen] = useState<'a' | 'b'>('a');
    return (
      <Tabs label="Example" tabs={[{ id: 'a', label: 'First' }, { id: 'b', label: 'Second' }]} chosen={chosen} onChoose={setChosen}>
        {chosen}
      </Tabs>
    );
  }
  const user = show(<Example />);
  await user.tab();
  await user.keyboard('{ArrowLeft}');
  expect(screen.getByRole('tab', { name: 'Second', selected: true })).toHaveFocus();
  expect(screen.getByRole('tabpanel', { name: 'Second' })).toHaveTextContent('b');
});

it('Button takes a key held down as one press', () => {
  show(<Button onClick={() => {}}>Go</Button>);
  // The browser clicks once for each Enter that nobody prevented.
  const pressed = (repeat: boolean, key = 'Enter') => fireEvent.keyDown(screen.getByRole('button'), { key, repeat });
  expect([pressed(false), pressed(true), pressed(true, 'Tab')]).toEqual([true, false, true]);
});

it('Switch and Button do nothing while disabled', async () => {
  const act = vi.fn();
  const user = show(
    <>
      <Switch label="Off" on={false} disabled onChange={act} /><Button disabled onClick={act}>Go</Button>
      <Switch label="Live" on={false} onChange={act} />
    </>,
  );
  await user.click(screen.getByRole('switch', { name: 'Off' }));
  await user.click(screen.getByRole('button', { name: 'Go' }));
  expect(act).not.toHaveBeenCalled();
  await user.click(screen.getByRole('switch', { name: 'Live' }));
  expect(act.mock.calls).toEqual([[true]]);
});

it('Stars say how many there are', () => {
  show(<Stars value={2} />);
  expect(screen.getByRole('img', { name: '2 de 3 estrelas' })).toBeVisible();
});

it('Hint shows on focus and describes what it is about', async () => {
  const user = show(<Hint text="Why"><Button onClick={() => {}}>Go</Button></Hint>);
  expect(screen.queryByRole('tooltip')).toBeNull();
  await user.tab();
  expect(screen.getByRole('tooltip')).toHaveTextContent('Why');
  expect(screen.getByRole('button')).toHaveAccessibleDescription('Why');
  await user.tab();
  expect(screen.queryByRole('tooltip')).toBeNull();
});

describe('ConfirmDialog', () => {
  function Example({ onConfirm }: { onConfirm(): void }) {
    const [asking, setAsking] = useState(false);
    return (
      <>
        <Button onClick={() => setAsking(true)}>Ask</Button>
        {asking && (
          <ConfirmDialog title="Sure?" confirm="Yes" onConfirm={onConfirm} onCancel={() => setAsking(false)}>For ever.</ConfirmDialog>
        )}
      </>
    );
  }

  it('keeps the focus after a click on its text or beside it', async () => {
    const user = show(<Example onConfirm={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    await user.click(screen.getByText('For ever.'));
    await user.click(screen.getByRole('alertdialog').parentElement!);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('starts on Cancel, keeps the focus inside, and gives it back', async () => {
    const onConfirm = vi.fn();
    const behind = vi.fn();
    const user = show(<Example onConfirm={onConfirm} />);
    document.addEventListener('keydown', behind, { once: true });
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('alertdialog', { name: 'Sure?' })).toHaveAccessibleDescription('For ever.');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(behind.mock.lastCall![0]).toHaveProperty('defaultPrevented', true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ask' })).toHaveFocus();

    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.tab({ shift: true });
    await user.keyboard('{Enter}');
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe('issue icons', () => {
  it('have a picture of their own for every issue', () => {
    const issues: IssueType[] = [
      'brokenGlass', 'stuckDoor', 'deadLight', 'leakingPipe', 'alarmFault', 'stuckElevator',
      'powerFailure', 'waterFailure', 'pumpFailure', 'elevatorCrash', 'fire',
    ];
    const drawings = issues.map((name) => render(<Icon name={name} />).container.innerHTML);
    expect(new Set(drawings).size).toBe(11);
  });
});
