import React, { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

// Native modals make the background inert, including any editor under a
// sync conflict. The keyboard loop also works where showModal is unavailable.
export default function Dialog({ titleId, onClose, alert = false, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const dialog = ref.current;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    const target = dialog.querySelector('[data-initial-focus]') || dialog.querySelector('button');
    target?.focus();
    return () => {
      dialog.close?.();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function handleKeys(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose?.();
    }
    if (event.key !== 'Tab') return;
    const fields = ref.current.querySelectorAll('button:enabled, input:enabled, select:enabled, textarea:enabled');
    const first = fields[0];
    const last = fields[fields.length - 1];
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return (
    <dialog ref={ref} aria-modal="true" role={alert ? 'alertdialog' : 'dialog'}
      aria-labelledby={titleId} className="app-dialog print:hidden"
      onKeyDown={handleKeys} onCancel={event => { event.preventDefault(); onClose?.(); }}>
      {children}
    </dialog>
  );
}

export function DialogHeader({ id, title, onClose, closeLabel = 'Close ' + title }) {
  return (
    <div className="flex items-center justify-between p-4 border-b border-slate-700">
      <h2 id={id} className="text-lg font-bold">{title}</h2>
      <button type="button" aria-label={closeLabel} onClick={onClose} className="icon-button">
        <X size={20} />
      </button>
    </div>
  );
}
