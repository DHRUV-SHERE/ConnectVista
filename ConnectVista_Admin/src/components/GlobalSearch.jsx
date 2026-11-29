import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Search } from 'lucide-react';
import { NAV_ITEMS } from './nav';
import { Spinner, cx } from './ui';
import { getProviders, getSeekers } from '../services/api';
import { contactService, supportService } from '../services/adminServices';
import { useDebounced } from '../hooks/useData';

const unwrap = (r) => (r.status === 'fulfilled' ? r.value : null);

/** Command-palette style global search: pages + seekers + providers + contacts + support. */
export default function GlobalSearch({ onClose }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 300);
  const [remote, setRemote] = useState([]);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const seq = useRef(0);

  useEffect(() => {
    const prev = document.activeElement;
    input.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);

  useEffect(() => {
    if (q.length < 2) { setRemote([]); setBusy(false); return; }
    const id = ++seq.current;
    setBusy(true);
    Promise.allSettled([
      getSeekers({ search: q, limit: 5 }),
      getProviders({ search: q, limit: 5 }),
      contactService.getContacts(1, 5, { search: q }),
      supportService.getSupportRequests(1, 5, { search: q }),
    ]).then(([seek, prov, con, sup]) => {
      if (id !== seq.current) return;
      const out = [];
      (unwrap(seek)?.data?.data || []).forEach((s) => out.push({
        id: `s-${s._id}`, group: 'Seekers', title: s.name || s.userId?.email || 'Seeker',
        sub: s.userId?.email, to: `/admin/users/seekers?q=${encodeURIComponent(s.name || s.userId?.email || q)}`,
      }));
      (unwrap(prov)?.data?.data || []).forEach((p) => out.push({
        id: `p-${p._id}`, group: 'Providers', title: p.businessName || p.name || 'Provider',
        sub: p.userId?.email, to: `/admin/users/providers?q=${encodeURIComponent(p.businessName || p.name || q)}`,
      }));
      (unwrap(con)?.data || []).forEach((c) => out.push({
        id: `c-${c._id}`, group: 'Contacts', title: c.subject, sub: `${c.name} - ${c.email}`,
        to: `/admin/contacts?q=${encodeURIComponent(c.subject || q)}`,
      }));
      (unwrap(sup)?.data || []).forEach((r) => out.push({
        id: `r-${r._id}`, group: 'Support', title: r.title, sub: r.providerId?.businessName || r.providerId?.name,
        to: `/admin/support?q=${encodeURIComponent(r.title || q)}`,
      }));
      setRemote(out);
      setBusy(false);
    });
  }, [q]);

  const pages = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return NAV_ITEMS.filter((i) => !needle || i.label.toLowerCase().includes(needle)).map((i) => ({
      id: `pg-${i.path}`, group: 'Pages', title: i.label, to: i.path, icon: i.icon,
    }));
  }, [query]);

  const results = useMemo(() => [...pages, ...remote], [pages, remote]);
  useEffect(() => { setActive(0); }, [results.length, query]);

  const go = (r) => { onClose(); navigate(r.to); };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active]); }
  };

  useEffect(() => {
    document.getElementById(`gs-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  let lastGroup = null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start justify-center p-3 pt-[10vh] sm:p-6 sm:pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-ink/50 animate-fade" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Global search" className="relative flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-pop animate-pop">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="gs-list"
            aria-activedescendant={results[active] ? `gs-opt-${active}` : undefined}
            placeholder="Search pages, users, providers, contacts, support"
            aria-label="Search"
            className="h-12 w-full bg-transparent text-[0.95rem] text-ink placeholder:text-ink-3 focus:outline-none"
          />
          {busy && <Spinner size="sm" label="Searching" className="text-ink-3" />}
        </div>
        <ul id="gs-list" role="listbox" className="overflow-y-auto p-1.5">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-ink-3">{busy ? 'Searching...' : 'No results'}</li>
          )}
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            return (
              <li key={r.id} role="presentation">
                {header && <p className="px-2.5 pb-1 pt-2.5 text-xs font-semibold text-ink-3">{header}</p>}
                <div
                  id={`gs-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                  className={cx('flex cursor-pointer items-center gap-3 rounded-control px-2.5 py-2', i === active ? 'bg-brand-soft text-brand-ink' : 'text-ink')}
                >
                  {r.icon && <r.icon size={16} className="shrink-0" aria-hidden="true" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.title}</p>
                    {r.sub && <p className="truncate text-xs text-ink-3">{r.sub}</p>}
                  </div>
                  {i === active && <CornerDownLeft size={14} className="shrink-0 text-ink-3" aria-hidden="true" />}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body
  );
}
