import { cx } from './cx';

/**
 * Skeleton placeholder. Size with className (e.g. "h-4 w-40").
 * @prop lines  render N stacked text lines (last one shorter)
 * @prop circle round avatar placeholder
 */
export default function Skeleton({ className, lines, circle = false }) {
  if (lines) {
    return (
      <div className={cx('flex flex-col gap-2.5', className)} aria-hidden="true">
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className={cx('skeleton h-3.5', i === lines - 1 ? 'w-2/3' : 'w-full')} />
        ))}
      </div>
    );
  }
  return <div aria-hidden="true" className={cx('skeleton', circle && 'rounded-full!', className || 'h-4 w-full')} />;
}
