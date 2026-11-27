import { L } from '../ds';

export interface ConfirmProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  confirmIcon?: string;
  tone?: 'danger' | 'default';
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** DS ConfirmDialog. Confirmation dialogs keep "Cancel". */
export function ConfirmDialog(p: ConfirmProps) {
  return <L.ConfirmDialog {...p} cancelLabel={p.cancelLabel || 'Cancel'} />;
}

/** Deactivate / Activate confirmation used by every module. */
export function StatusConfirm({ open, activate, name, consequence, onConfirm, onCancel }: {
  open: boolean;
  activate: boolean;
  name: string;
  consequence?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      tone={activate ? 'default' : 'danger'}
      title={activate ? `Activate ${name}?` : `Deactivate ${name}?`}
      description={activate
        ? `${name} becomes available for selection again.`
        : consequence || `${name} will no longer appear in dropdowns. Existing records keep it.`}
      confirmLabel={activate ? 'Activate' : 'Deactivate'}
      confirmIcon={activate ? 'toggle_on' : 'block'}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/** "Discard changes?" before leaving a dirty page form. */
export function DiscardConfirm({ open, onKeep, onDiscard }: { open: boolean; onKeep: () => void; onDiscard: () => void }) {
  return (
    <ConfirmDialog
      open={open}
      title="Discard changes?"
      description="What you entered in this form will be lost."
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      onConfirm={onDiscard}
      onCancel={onKeep}
    />
  );
}
