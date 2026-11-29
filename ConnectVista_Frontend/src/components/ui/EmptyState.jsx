import { cx } from './cx';

/**
 * EmptyState - for empty lists, no results, errors-in-place
 * @prop icon   a lucide icon component (not element), e.g. icon={Inbox}
 * @prop title, description
 * @prop action node (usually a <Button>)
 */
export default function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cx('flex flex-col items-center text-center px-6 py-14 rounded-card border border-dashed border-line-strong bg-surface', className)}>
      {Icon && (
        <span className="mb-4 grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon size={26} strokeWidth={1.75} aria-hidden="true" />
        </span>
      )}
      <h3 className="text-h3 font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
