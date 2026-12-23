import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { t } from '../copy';
import { App } from './App';

describe('App', () => {
  it('shows only the title from the copy', () => {
    const { container } = render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('common.title'));
    expect(container.textContent).toBe(t('common.title'));
  });
});
