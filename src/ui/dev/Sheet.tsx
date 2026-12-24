/** Every clay component in its states, for looking at. The texts are borrowed from the game's copy. */
import { type ReactNode, useState } from 'react';
import { t } from '../../copy/index.ts';
import {
  Badge, Button, ClayRoot, ConfirmDialog, EmptyState, Hint, Icon, iconNames, List, ListRow, MoneyField, NumberField,
  ProgressBar, Stars, Switch, Tabs,
} from '../clay/index.ts';

const nothing = () => {};

function Panel({ children, width = 380 }: { children: ReactNode; width?: number }) {
  return (
    <div style={{ display: 'grid', gap: 20, alignContent: 'start', width, padding: 24, background: 'var(--cream)', borderRadius: 'var(--round-l)', boxShadow: 'var(--raised)' }}>
      {children}
    </div>
  );
}

const Line = ({ children }: { children: ReactNode }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>{children}</div>
);

export function Sheet() {
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState<'bill' | 'email'>('bill');
  const [cents, setCents] = useState(12_050);
  const [percent, setPercent] = useState(100);
  const [asking, setAsking] = useState(false);
  return (
    <ClayRoot>
      <div style={{ display: 'flex', gap: 18, padding: 20, height: '100%', overflow: 'auto', pointerEvents: 'auto' }}>
        <Panel>
          <Line>
            <Button onClick={nothing}>{t('ui.pause')}</Button>
            <Button tone="primary" icon="play" onClick={nothing}>{t('ui.resume')}</Button>
            <Button tone="danger" onClick={() => setAsking(true)}>{t('ui.close')}</Button>
            <Button disabled onClick={nothing}>{t('ui.jobs.hire')}</Button>
          </Line>
          <Line>
            <Button small onClick={nothing}>{t('ui.building.show')}</Button>
            <Button small tone="primary" onClick={nothing}>{t('ui.start')}</Button>
            <Button small tone="danger" onClick={nothing}>{t('ui.close')}</Button>
            <Button small disabled onClick={nothing}>{t('ui.start')}</Button>
          </Line>
          <Line>
            <Badge>{t('ui.due.days', { days: 3 })}</Badge><Badge tone="good">{t('ui.building.quiet')}</Badge>
            <Badge tone="warning">{t('ui.due.today')}</Badge><Badge tone="bad">{t('ui.due.late')}</Badge>
          </Line>
          <ProgressBar label={t('ui.reputation')} value={72} />
          <ProgressBar label={t('ui.building.anger')} value={45} tone="warning" />
          <ProgressBar label={t('ui.building.anger')} value={88} tone="bad" />
          <Line>{[0, 1, 2, 3].map((value) => <Stars key={value} value={value} />)}</Line>
          <Line>
            <Hint text={t('ui.pausedDetail')}><Button small onClick={nothing}>{t('ui.paused')}</Button></Hint>
          </Line>
        </Panel>
        <Panel>
          <Tabs
            label={t('ui.inbox.title')} chosen={tab} onChoose={setTab}
            tabs={[{ id: 'bill', label: t('ui.inbox.bills'), count: 4 }, { id: 'email', label: t('ui.inbox.emails'), count: 11 }]}
          >
            <List>
              <ListRow icon="coin" title={t('ui.task.bill')} detail={<Badge tone="bad">{t('ui.due.late')}</Badge>} end={<Button small tone="primary" onClick={nothing}>{t('ui.start')}</Button>} />
              <ListRow icon="buildings" title={t('ui.buildings.title')} detail={t('ui.size.M')} onSelect={nothing} />
            </List>
          </Tabs>
          <Switch label={t('ui.department.office')} on={on} onChange={setOn} />
          <Switch label={t('ui.department.cleaning')} on={!on} onChange={(next) => setOn(!next)} />
          <Switch label={t('ui.department.maintenance')} on disabled onChange={nothing} />
          <MoneyField label={t('ui.department.cleaning')} valueCents={cents} onChange={setCents} />
          <NumberField label={t('ui.reputation')} value={percent} unit="%" step={5} min={50} max={200} onChange={setPercent} />
        </Panel>
        <Panel width={400}>
          <EmptyState icon="inbox" title={t('ui.inbox.empty')}>{t('ui.inbox.emptyDetail')}</EmptyState>
          <Line>{iconNames.map((name) => <Icon key={name} name={name} size={56} />)}</Line>
        </Panel>
      </div>
      {asking && (
        <ConfirmDialog title={t('ui.firstShop.title')} confirm={t('ui.close')} danger onConfirm={() => setAsking(false)} onCancel={() => setAsking(false)}>
          {t('ui.firstShop.intro')}
        </ConfirmDialog>
      )}
    </ClayRoot>
  );
}
