import { memo } from 'react';
import type { Department } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { Stars } from '../clay/index.ts';
import './Skills.css';

const DEPARTMENTS: readonly Department[] = ['office', 'cleaning', 'maintenance'];

/** The stars someone has in each department. */
export const Skills = memo((stars: Record<Department, number>) => (
  <span className="skills">
    {DEPARTMENTS.map((department) => (
      <span key={department}>{t(`ui.department.${department}`)}<Stars value={stars[department]} /></span>
    ))}
  </span>
));
