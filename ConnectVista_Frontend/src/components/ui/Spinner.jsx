import { cx } from './cx';

const sizes = { xs: 'size-3.5', sm: 'size-4', md: 'size-6', lg: 'size-9' };

/** Accessible inline spinner. Inherits currentColor. */
export default function Spinner({ size = 'md', label = 'Loading', className }) {
  return (
    <span role="status" className={cx('inline-flex items-center', className)}>
      <svg
        className={cx('animate-spin-slow', sizes[size] || sizes.md)}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
