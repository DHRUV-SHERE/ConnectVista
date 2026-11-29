import { cx } from './cx';

/** EmptyState - empty lists, no results, errors in place. icon = lucide component. */
export default function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cx('flex flex-col items-center text-center px-6 py-12', className)}>
      {Icon && (
        <span className="mb-3 grid size-11 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
        </span>
      )}
      <h3 className="text-h3 font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
