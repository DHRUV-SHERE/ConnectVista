import { cx } from './cx';

/**
 * PageHeader - title row for app pages
 * @prop title (string), description (string|node)
 * @prop actions node(s) aligned right (wraps under title on mobile)
 * @prop breadcrumb node rendered above the title
 */
export default function PageHeader({ title, description, actions, breadcrumb, className }) {
  return (
    <header className={cx('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-6 sm:mb-8', className)}>
      <div className="min-w-0">
        {breadcrumb && <div className="mb-2 text-sm text-ink-3">{breadcrumb}</div>}
        <h1 className="text-h2 font-semibold text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}
