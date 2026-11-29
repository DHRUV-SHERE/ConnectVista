import { cx } from './cx';

const pad = { none: '', sm: 'p-3', md: 'p-4 sm:p-5', lg: 'p-5 sm:p-6' };
const tones = {
  default: 'bg-surface border-line',
  muted: 'bg-surface-2 border-transparent',
  brand: 'bg-brand-soft border-brand/20',
};

/** Card - the single container primitive. Do not nest cards. */
export default function Card({ as: Tag = 'div', padding = 'md', interactive = false, tone = 'default', className, children, ...rest }) {
  return (
    <Tag
      className={cx(
        'rounded-card border',
        tones[tone],
        pad[padding],
        interactive && 'transition-[border-color,background-color] duration-200 ease-out-expo hover:border-line-strong hover:bg-surface-2',
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
