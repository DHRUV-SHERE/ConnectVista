import { useEffect, useState } from 'react';
import { Button, Modal, Textarea } from './ui';

/**
 * Confirm dialog with optional reason field.
 * onConfirm(reason) may be async; the dialog shows a busy state until it settles.
 */
export default function ConfirmDialog({
  open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', tone = 'primary',
  reasonLabel, reasonRequired = false, children,
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setReason(''); setBusy(false); } }, [open]);

  const submit = async (e) => {
    e?.preventDefault();
    if (reasonRequired && !reason.trim()) return;
    setBusy(true);
    try { await onConfirm(reason.trim()); } finally { setBusy(false); }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={tone} loading={busy} disabled={reasonRequired && !reason.trim()} onClick={submit}>{confirmLabel}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {children}
        {reasonLabel && (
          <Textarea label={reasonLabel} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required={reasonRequired} maxLength={1000} />
        )}
      </form>
    </Modal>
  );
}
