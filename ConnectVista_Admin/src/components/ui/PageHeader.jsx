import { cx } from './cx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

/** PageHeader - title row. actions wrap under the title on mobile. */
export default function PageHeader({ title, description, actions, breadcrumb, className }) {
  useDocumentTitle(typeof title === 'string' ? title : undefined);
  return (
    <header className={cx('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5', className)}>
      <div className="min-w-0">
        {breadcrumb && <div className="mb-1.5 text-sm text-ink-3">{breadcrumb}</div>}
        <h1 className="text-h2 font-semibold text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}
