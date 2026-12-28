/** The player's sheet: the level in each department, and what it is worth. */
import { SKILLS, type SkillLevel } from '../../config/balance.ts';
import type { Department } from '../../contracts/types.ts';
import { t } from '../../copy/index.ts';
import { DEPARTMENTS } from '../../engine/business/departments.ts';
import { skillProgress } from '../../rules/skills.ts';
import { ProgressBar } from '../clay/index.ts';
import { useGameValue } from '../game.tsx';
import { percent } from './Skills.tsx';
import type { WindowDef } from './types.ts';
import './player.css';

/** The level that times are compared with. */
const USUAL: SkillLevel = 3;

function timeText(level: SkillLevel): string {
  const change = SKILLS.levels[level].timeFactor / SKILLS.levels[USUAL].timeFactor - 1;
  if (!Math.round(change * 100)) return t('player.same', { level: USUAL });
  return t(change > 0 ? 'player.slower' : 'player.faster', { percent: percent(Math.abs(change)), level: USUAL });
}

function Skill({ department }: { department: Department }) {
  const points = useGameValue((state) => state.player.skills[department]);
  const { level, gained, needed } = skillProgress(points);
  const name = t(`ui.department.${department}`);
  const left = needed === null ? 0 : Math.ceil(needed - gained);
  return (
    <div className="player-part" role="group" aria-label={name}>
      <h3>{name}</h3>
      <strong>{t('player.levelOf', { level, max: SKILLS.maxLevel })}</strong>
      {/* At the top the bar is full. */}
      <ProgressBar label={name} value={needed === null ? 1 : gained} max={needed ?? 1} />
      <p>{needed === null ? t('player.top') : t(left === 1 ? 'player.nextOne' : 'player.next', { points: left, level: level + 1 })}</p>
      <p>{timeText(level)}</p>
      {department === 'maintenance' && <p>{t('player.returns', { percent: percent(SKILLS.levels[level].returnChance) })}</p>}
    </div>
  );
}

function Content() {
  return (
    <>
      {DEPARTMENTS.map((department) => <Skill key={department} department={department} />)}
      <p className="clay-note">{t('player.grow')}</p>
    </>
  );
}

export const player: WindowDef = {
  id: 'player', title: 'player.title', icon: 'medal', roof: 'plum',
  width: 400, height: 560, start: { x: 1, y: 1 }, Content,
};
