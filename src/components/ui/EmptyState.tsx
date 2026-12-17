import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** Estado vacío compartido (mismo diseño en Overview, Growth y Finance) */
export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-surface/70 px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface-2 text-fg-muted">
        <Icon className="size-5" />
      </span>
      <h2 className="mt-4 text-[15px] font-semibold text-fg">{title}</h2>
      <p className="mt-1 max-w-md text-[13px] leading-relaxed text-fg-subtle">{text}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </section>
  );
}
