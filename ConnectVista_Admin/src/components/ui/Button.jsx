import { cx } from './cx';
import Spinner from './Spinner';

const base =
  'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none cursor-pointer ' +
  'rounded-control transition-[transform,background-color,border-color,color] duration-200 ease-out-expo ' +
  'active:translate-y-px disabled:opacity-55 disabled:pointer-events-none aria-busy:pointer-events-none ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

const variants = {
  primary: 'bg-brand-solid text-on-brand hover:bg-brand-strong',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2 hover:border-ink-3',
  soft: 'bg-brand-soft text-brand-ink hover:brightness-95',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'bg-danger text-bg hover:brightness-95',
  'danger-soft': 'bg-danger-soft text-danger hover:brightness-95',
  link: 'text-brand underline-offset-4 hover:underline',
};
const sizes = {
  xs: 'h-7 px-2.5 text-xs',
  sm: 'h-8 px-3 text-sm',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-6 text-[0.95rem]',
};

/**
 * Button
 * @prop variant 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'danger-soft' | 'link'
 * @prop size    'xs' | 'sm' | 'md' | 'lg'
 * @prop loading shows spinner, blocks clicks, sets aria-busy
 * @prop iconLeft / iconRight React nodes
 * @prop as      element or component (e.g. Link)
 */
export default function Button({
  as: Tag = 'button', variant = 'primary', size = 'md', loading = false, iconLeft, iconRight,
  fullWidth = false, className, children, disabled, type, ...rest
}) {
  const isNative = Tag === 'button';
  return (
    <Tag
      {...(isNative ? { type: type || 'button', disabled: disabled || loading } : {})}
      aria-busy={loading || undefined}
      aria-disabled={!isNative && (disabled || loading) ? true : undefined}
      className={cx(base, variants[variant], variant !== 'link' && sizes[size], fullWidth && 'w-full', className)}
      {...rest}
    >
      {loading ? <Spinner size="sm" label="Loading" /> : iconLeft}
      {children}
      {!loading && iconRight}
    </Tag>
  );
}
