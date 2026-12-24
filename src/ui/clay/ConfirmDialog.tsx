import { type ReactNode, useId } from 'react';
import { t } from '../../copy/index.ts';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';

/** Render it only while the question is open. Focus starts on Cancel and goes back when it closes. */
export function ConfirmDialog({ title, children, confirm, danger, onConfirm, onCancel }: {
  title: string; children: ReactNode; confirm: string; danger?: boolean; onConfirm(): void; onCancel(): void;
}) {
  const id = useId();
  return (
    <Dialog role="alertdialog" title={title} describedBy={id} onClose={onCancel}>
      <div id={id}>{children}</div>
      <div className="clay-actions">
        <Button onClick={onCancel}>{t('ui.cancel')}</Button>
        <Button tone={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirm}</Button>
      </div>
    </Dialog>
  );
}
