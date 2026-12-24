/** What the windows of workers and of the job market both show about a person. */
import { memo } from 'react';
import { TRAITS } from '../../config/balance.ts';
import type { Department, Trait } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import { Stars } from '../clay/index.ts';
import './Skills.css';

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** What the trait adds, as copy parameters. */
export const traitParams = (trait: Trait) => ({ percent: percent(TRAITS[trait].speedBonus + TRAITS[trait].accuracyBonus) });

/** The names of the departments, over the columns of `Skills`. */
export const SkillsHead = () => (
  <span className="skills skills-head" aria-hidden="true">
    {DEPARTMENTS.map((department) => <span key={department}>{t(`ui.department.${department}`)}</span>)}
  </span>
);

/** The stars someone has in each department. Put a `SkillsHead` over the list. */
export const Skills = memo((stars: Record<Department, number>) => (
  <span className="skills">
    {DEPARTMENTS.map((department) => (
      <span key={department}>
        <span className="skills-name">{t(`ui.department.${department}`)}</span><Stars value={stars[department]} />
      </span>
    ))}
  </span>
));

export const TraitLine = memo(({ trait }: { trait: Trait }) => (
  <span className="trait-line">
    <strong>{t(`ui.workers.trait.${trait}`)}</strong>: {t(`ui.workers.traitShort.${trait}`, traitParams(trait))}
  </span>
));
