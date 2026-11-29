import { cx } from './cx';

const tones = {
  neutral: 'bg-surface-2 text-ink-2',
  brand: 'bg-brand-soft text-brand-ink',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

/**
 * Badge / status pill
 * @prop tone 'neutral' | 'brand' | 'success' | 'warning' | 'danger'
 * @prop dot  show a leading status dot
 * @prop icon optional node
 */
export default function Badge({ tone = 'neutral', dot = false, icon, className, children, ...rest }) {
  return (
    <span
      className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap', tones[tone], className)}
      {...rest}
    >
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {icon}
      {children}
    </span>
  );
}
