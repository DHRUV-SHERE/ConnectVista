import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { NAV_GROUPS } from './nav';
import { cx } from './ui';
import { useAuth } from '../context/AuthContext';

/**
 * Sidebar
 * desktop (lg+): fixed rail, collapsible (collapsed = icons only)
 * mobile: off-canvas drawer toggled by `mobileOpen`
 */
export default function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { logout } = useAuth();
  const { pathname } = useLocation();
  const drawer = useRef(null);

  // Close the drawer on navigation
  useEffect(() => { onCloseMobile(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onCloseMobile(); };
    document.addEventListener('keydown', onKey);
    drawer.current?.querySelector('a')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const compact = collapsed && !mobileOpen;

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-ink/50 animate-fade lg:hidden" onClick={onCloseMobile} aria-hidden="true" />
      )}
      <aside
        ref={drawer}
        id="admin-sidebar"
        aria-label="Primary"
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-line bg-surface',
          'w-64 transition-[transform,width] duration-300 ease-out-expo',
          mobileOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full',
          'lg:translate-x-0 lg:shadow-none',
          collapsed ? 'lg:w-[4.25rem]' : 'lg:w-60'
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-3.5">
          <img src="/ConnectVistaLogo.png" alt="" width="32" height="32" className="size-8 shrink-0 rounded-md object-contain" />
          {!compact && (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate font-display text-base font-semibold tracking-tight text-ink">ConnectVista</p>
              <p className="text-xs text-ink-3">Admin console</p>
            </div>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close menu"
            className="ml-auto grid size-8 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink lg:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="Main">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-3 last:mb-0">
              {!compact ? (
                <p className="px-2.5 pb-1 text-xs font-semibold text-ink-3">{group.label}</p>
              ) : (
                <div className="mx-2 mb-1.5 border-t border-line first:hidden" aria-hidden="true" />
              )}
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      end={item.end}
                      title={compact ? item.label : undefined}
                      aria-label={compact ? item.label : undefined}
                      className={({ isActive }) =>
                        cx(
                          'group flex h-9 items-center gap-3 rounded-control px-2.5 text-sm font-medium transition-colors',
                          compact && 'justify-center',
                          isActive ? 'bg-brand-soft text-brand-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                        )
                      }
                    >
                      <item.icon size={18} className="shrink-0" aria-hidden="true" />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 space-y-0.5 border-t border-line p-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            aria-controls="admin-sidebar"
            title={collapsed ? 'Expand sidebar' : undefined}
            className={cx('hidden h-9 w-full items-center gap-3 rounded-control px-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink lg:flex', collapsed && 'justify-center')}
          >
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            {!collapsed && 'Collapse'}
          </button>
          <button
            type="button"
            onClick={logout}
            title={compact ? 'Log out' : undefined}
            aria-label={compact ? 'Log out' : undefined}
            className={cx('flex h-9 w-full items-center gap-3 rounded-control px-2.5 text-sm font-medium text-ink-2 hover:bg-danger-soft hover:text-danger', compact && 'justify-center')}
          >
            <LogOut size={18} aria-hidden="true" />
            {!compact && 'Log out'}
          </button>
        </div>
      </aside>
    </>
  );
}
