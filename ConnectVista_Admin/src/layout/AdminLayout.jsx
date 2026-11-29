import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import { cx } from '../components/ui';

const GlobalSearch = lazy(() => import('../components/GlobalSearch'));
const KEY = 'cv-admin-sidebar';

const readCollapsed = () => {
  try { return localStorage.getItem(KEY) === 'collapsed'; } catch { return false; }
};

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try { localStorage.setItem(KEY, c ? 'expanded' : 'collapsed'); } catch { /* ignore */ }
      return !c;
    });
  };
  const closeMobile = useCallback(() => setMobileOpen(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen bg-bg">
      <a href="#main" className="sr-only-focusable fixed left-3 top-3 z-[200] rounded-control bg-brand-solid px-3 py-2 text-sm font-semibold text-on-brand">
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapsed} mobileOpen={mobileOpen} onCloseMobile={closeMobile} />

      <div className={cx('min-h-screen transition-[padding] duration-300 ease-out-expo', collapsed ? 'lg:pl-[4.25rem]' : 'lg:pl-60')}>
        <Header onOpenMenu={() => setMobileOpen(true)} onOpenSearch={() => setSearchOpen(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] px-[var(--page-gutter)] py-5 outline-none">
          <Outlet />
        </main>
      </div>

      {searchOpen && (
        <Suspense fallback={null}>
          <GlobalSearch onClose={closeSearch} />
        </Suspense>
      )}
    </div>
  );
}
