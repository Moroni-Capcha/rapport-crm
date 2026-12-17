import { AlertTriangle } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../../lib/i18n';
import { Button } from './primitives';

/**
 * Confirmación dentro de la app (nunca `window.confirm()`): Esc o "Cancelar" cierran,
 * el foco arranca en "Cancelar" para que una acción destructiva no se confirme por accidente.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  danger = true,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const t = useT();
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4 pt-[18vh]">
      <div className="animate-fade-in fixed inset-0 bg-scrim/55 backdrop-blur-[2px]" onClick={onCancel} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="animate-pop relative w-full max-w-[440px] rounded-2xl border border-line-strong bg-surface shadow-2xl shadow-shade/60"
      >
        <div className="flex items-start gap-3 px-5 pb-4 pt-5">
          <span
            className={
              danger
                ? 'flex size-9 shrink-0 items-center justify-center rounded-xl border border-danger/30 bg-danger/10 text-danger'
                : 'flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-fg-muted'
            }
          >
            <AlertTriangle className="size-4" />
          </span>
          <div className="min-w-0 pt-0.5">
            <h2 id={titleId} className="text-[15px] font-semibold text-fg">
              {title}
            </h2>
            <div id={descId} className="mt-1 text-[13px] leading-relaxed text-fg-muted">
              {description}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <Button data-autofocus variant="outline" onClick={onCancel}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={onConfirm} className={danger ? 'bg-danger text-canvas hover:bg-danger/85' : undefined}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
