import { Menu, Search } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import NotificationBell from './NotificationBell';
import { titleForPath } from './nav';

export default function Header({ onOpenMenu, onOpenSearch }) {
  const { pathname } = useLocation();
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '');

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface px-[var(--page-gutter)]">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open menu"
        aria-controls="admin-sidebar"
        className="-ml-2 grid size-9 place-items-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink lg:hidden"
      >
        <Menu size={20} aria-hidden="true" />
      </button>

      <p className="min-w-0 truncate font-display text-base font-semibold tracking-tight text-ink lg:hidden">{titleForPath(pathname)}</p>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="Search users, contacts and pages"
        className="ml-auto flex h-9 min-w-0 items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5 text-sm text-ink-3 hover:border-ink-3 hover:text-ink-2 sm:w-full sm:max-w-sm"
      >
        <Search size={16} aria-hidden="true" className="shrink-0" />
        <span className="hidden flex-1 truncate text-left sm:block">Search users, contacts, pages</span>
        <kbd className="hidden rounded border border-line bg-surface-2 px-1.5 py-0.5 font-sans text-xs text-ink-3 md:block">
          {isMac ? '⌘' : 'Ctrl'} K
        </kbd>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <NotificationBell />
        <ThemeToggle />
        <span className="ml-1 hidden size-8 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-ink sm:grid" title="Signed in as admin" aria-label="Signed in as admin">
          AD
        </span>
      </div>
    </header>
  );
}
