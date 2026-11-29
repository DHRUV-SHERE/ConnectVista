import { cx } from './cx';
import Spinner from './Spinner';

const base =
  'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none cursor-pointer ' +
  'rounded-control transition-[transform,background-color,border-color,box-shadow,color] duration-200 ease-out-expo ' +
  'active:translate-y-px disabled:opacity-55 disabled:pointer-events-none aria-busy:pointer-events-none ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

const variants = {
  primary: 'bg-brand-solid text-on-brand shadow-sm hover:bg-brand-strong hover:shadow-md',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2 hover:border-ink-3',
  soft: 'bg-brand-soft text-brand-ink hover:shadow-xs hover:brightness-95',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  danger: 'bg-danger text-white hover:brightness-95 shadow-sm',
  link: 'text-brand underline-offset-4 hover:underline',
};
const sizes = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-[0.95rem]',
  lg: 'h-[3.25rem] px-7 text-base',
};

/**
 * Button
 * @prop variant  'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'link'
 * @prop size     'sm' | 'md' | 'lg'
 * @prop loading  shows spinner, blocks clicks, sets aria-busy
 * @prop iconLeft / iconRight  React nodes (e.g. <Plus size={16} />)
 * @prop fullWidth
 * @prop as       element or component to render (e.g. Link) - pass `to` etc. through
 */
export default function Button({
  as: Tag = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  iconLeft,
  iconRight,
  fullWidth = false,
  className,
  children,
  disabled,
  type,
  ...rest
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
