import { cx } from './cx';

const pad = { none: '', sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-6 sm:p-8' };
const tones = {
  default: 'bg-surface border-line',
  muted: 'bg-surface-2 border-transparent',
  brand: 'bg-brand-soft border-brand/20',
};

/**
 * Card - the single container primitive. Do not nest cards.
 * @prop padding 'none' | 'sm' | 'md' | 'lg'
 * @prop interactive adds hover lift (use for clickable cards / links)
 * @prop as element or component (e.g. Link, 'section')
 * @prop tone 'default' | 'muted' | 'brand'
 */
export default function Card({ as: Tag = 'div', padding = 'md', interactive = false, tone = 'default', className, children, ...rest }) {
  return (
    <Tag
      className={cx(
        'rounded-card border shadow-xs',
        tones[tone],
        pad[padding],
        interactive &&
          'transition-[transform,box-shadow,border-color] duration-200 ease-out-expo hover:-translate-y-0.5 hover:shadow-md hover:border-line-strong',
        className
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
