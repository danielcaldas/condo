import { t } from '../../copy/index.ts';
import { Switch } from '../clay/index.ts';
import { useGameAccess } from '../game.tsx';

/** The answer to the question after an absence, for whoever changes their mind. */
export function WhenAway() {
  const { pausesAway, setPausesAway } = useGameAccess();
  return (
    <section className="finances-away">
      <h3>{t('ui.away.title')}</h3>
      <Switch label={t('ui.away.pause')} on={pausesAway} onChange={setPausesAway} />
      <p className="clay-note">{t('ui.away.rule')}</p>
    </section>
  );
}
