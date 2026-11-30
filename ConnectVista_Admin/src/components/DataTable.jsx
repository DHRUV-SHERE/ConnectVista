import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Download, Search, SearchX, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, EmptyState, Skeleton, cx } from './ui';
import RowMenu from './RowMenu';
import { downloadCsv } from '../lib/csv';
import { useMedia } from '../hooks/useMedia';
import { useDebounced } from '../hooks/useData';

const PAGE_SIZES = [10, 20, 25, 50, 100];

const textOf = (v) => (v == null ? '' : typeof v === 'object' ? '' : String(v));

/**
 * DataTable - sort, search, pagination, selection, CSV export. Below md it renders stacked cards.
 *
 * Client mode (default): `data` is the full list; sort / search / paging happen here.
 * Server mode: pass `server` (see useServerList().tableProps). `data` is the current page only;
 *   search, paging and page size are reported through callbacks. Column sorting is disabled
 *   (the admin API has no sort params). CSV export covers every row matching the current search and
 *   filters when `server.fetchAll()` is provided (useServerList does), otherwise the visible page.
 *   server = { total, page, pageSize, query, onPageChange(p), onPageSizeChange(n), onQueryChange(q), fetchAll?() }
 *
 * columns: [{
 *   key, header,
 *   accessor?(row)  plain value used for sort / search / CSV (default row[key])
 *   render?(row)    cell content (default accessor value)
 *   csv?(row)       CSV value (default accessor)
 *   sortable?       default true
 *   align?          'right' for numbers
 *   primary?        shown as the card title on mobile (default: first column)
 *   hideOnMobile?   omit from stacked card
 *   defaultHidden?  column starts hidden (user can show via Columns menu)
 *   className?
 * }]
 * rowActions?(row) -> [{ label, icon, onClick, tone, hidden }]
 * bulkActions?: [{ label, icon, onClick(rows), tone }]  (enables selection)
 * filters: node rendered in the toolbar next to search
 */
export default function DataTable({
  columns,
  data,
  loading = false,
  rowKey = '_id',
  searchPlaceholder = 'Search...',
  searchable = true,
  searchText,
  filters,
  rowActions,
  bulkActions,
  onRowClick,
  exportName,
  pageSize: initialPageSize = 10,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
  emptyIcon,
  emptyAction,
  caption,
  initialSort,
  initialQuery = '',
  server,
}) {
  const isMobile = useMedia('(max-width: 767px)');
  const [query, setQuery] = useState(server?.query ?? initialQuery);
  const debouncedQuery = useDebounced(query, server ? 350 : 200).trim();
  const q = debouncedQuery.toLowerCase();
  const [sort, setSort] = useState(initialSort || { key: null, dir: 'asc' });
  const [localPage, setPage] = useState(1);
  const [localPageSize, setPageSize] = useState(initialPageSize);
  const page = server ? server.page : localPage;
  const pageSize = server ? server.pageSize : localPageSize;
  const onQueryChange = server?.onQueryChange;
  useEffect(() => { onQueryChange?.(debouncedQuery); }, [debouncedQuery]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState(() => new Set());
  const [hidden, setHidden] = useState(() => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key)));
  const [colMenu, setColMenu] = useState(false);
  const colRef = useRef(null);

  const getKey = (row, i) => row[rowKey] ?? row.id ?? i;
  const get = (col, row) => (col.accessor ? col.accessor(row) : row[col.key]);
  const visibleCols = columns.filter((c) => !hidden.has(c.key));

  useEffect(() => {
    if (!colMenu) return undefined;
    const onDoc = (e) => { if (!colRef.current?.contains(e.target)) setColMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape') setColMenu(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [colMenu]);

  const filtered = useMemo(() => {
    if (server || !q) return data;
    return data.filter((row) => {
      const hay = searchText
        ? searchText(row)
        : columns.map((c) => textOf(get(c, row))).join(' ');
      return String(hay).toLowerCase().includes(q);
    });
  }, [data, q, columns, searchText, server]);

  const sorted = useMemo(() => {
    if (server || !sort.key) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return filtered;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = get(col, a);
      const bv = get(col, b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [filtered, sort, columns, server]);

  const totalCount = server ? server.total : sorted.length;
  const pages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, pages);
  const start = (safePage - 1) * pageSize;
  const rows = server ? sorted : sorted.slice(start, start + pageSize);
  const goPage = (p) => (server ? server.onPageChange(p) : setPage(p));
  const changePageSize = (n) => (server ? server.onPageSizeChange(n) : setPageSize(n));

  // Reset to first page when the result set changes shape
  useEffect(() => { if (!server) setPage(1); }, [q, pageSize, data, server]);
  // Drop selections that no longer exist
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev;
      const keys = new Set(data.map(getKey));
      const next = new Set([...prev].filter((k) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const toggleSort = (key) =>
    setSort((s) => (s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : { key: null, dir: 'asc' }));

  const selectable = !!bulkActions?.length;
  const pageKeys = rows.map(getKey);
  const allOnPage = pageKeys.length > 0 && pageKeys.every((k) => selected.has(k));
  const toggleRow = (k) => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const togglePage = () => setSelected((s) => {
    const n = new Set(s);
    if (allOnPage) pageKeys.forEach((k) => n.delete(k)); else pageKeys.forEach((k) => n.add(k));
    return n;
  });
  const selectedRows = data.filter((r, i) => selected.has(getKey(r, i)));

  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    const cols = visibleCols.map((c) => ({
      header: typeof c.header === 'string' ? c.header : c.key,
      value: (r) => (c.csv ? c.csv(r) : textOf(get(c, r))),
    }));
    let source = sorted;
    if (server?.fetchAll) {
      setExporting(true);
      try {
        source = await server.fetchAll();
      } catch {
        toast.error('Could not export all rows. Please try again.');
        setExporting(false);
        return;
      }
      setExporting(false);
    }
    downloadCsv(`${exportName || 'export'}-${new Date().toISOString().slice(0, 10)}`, cols, source);
  };

  const showToolbar = searchable || filters || exportName || columns.length > 4;

  const emptyNode = (server ? debouncedQuery : q)
    ? <EmptyState icon={SearchX} title="No matches" description={`Nothing matches "${query.trim()}". Try a different search or clear filters.`}
        action={<Button variant="secondary" size="sm" onClick={() => setQuery('')}>Clear search</Button>} />
    : <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} action={emptyAction} />;

  return (
    <section className="rounded-card border border-line bg-surface" aria-busy={loading || undefined}>
      {showToolbar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          {searchable && (
            <div className="relative min-w-0 flex-1 basis-56 sm:max-w-xs">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-9 w-full rounded-control border border-line-strong bg-surface pl-9 pr-8 text-sm text-ink placeholder:text-ink-3 hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20 [&::-webkit-search-cancel-button]:appearance-none"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          {filters}
          <div className="ml-auto flex items-center gap-2">
            {columns.length > 4 && !isMobile && (
              <div className="relative" ref={colRef}>
                <Button variant="secondary" size="sm" iconLeft={<Columns3 size={15} />} aria-haspopup="true" aria-expanded={colMenu} onClick={() => setColMenu((o) => !o)}>
                  Columns
                </Button>
                {colMenu && (
                  <div className="absolute right-0 top-full z-30 mt-1 min-w-48 rounded-card border border-line bg-surface p-2 shadow-lg animate-pop">
                    {columns.map((c) => (
                      <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-surface-2">
                        <input
                          type="checkbox"
                          checked={!hidden.has(c.key)}
                          disabled={!hidden.has(c.key) && visibleCols.length === 1}
                          onChange={() => setHidden((h) => { const n = new Set(h); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n; })}
                        />
                        {typeof c.header === 'string' ? c.header : c.key}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
            {exportName && (
              <Button variant="secondary" size="sm" iconLeft={<Download size={15} />} onClick={exportCsv} loading={exporting} disabled={loading || !sorted.length}>
                <span className="hidden sm:inline">{server && !server.fetchAll ? 'Export page' : 'Export CSV'}</span><span className="sm:hidden">CSV</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {selectable && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-soft px-3 py-2 text-sm text-brand-ink" role="region" aria-label="Bulk actions">
          <span className="font-semibold tnum">{selected.size} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions.map((a) => (
              <Button key={a.label} size="xs" variant={a.tone === 'danger' ? 'danger-soft' : 'secondary'}
                iconLeft={a.icon ? <a.icon size={14} /> : null} onClick={() => a.onClick(selectedRows)}>
                {a.label}
              </Button>
            ))}
          </div>
          <button type="button" className="ml-auto text-sm font-medium underline-offset-2 hover:underline" onClick={() => setSelected(new Set())}>
            Clear selection
          </button>
        </div>
      )}

      {loading ? (
        <div className="divide-y divide-line" role="status" aria-label="Loading data">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-4 w-1/5" />
              <Skeleton className="hidden h-4 w-1/6 sm:block" />
              <Skeleton className="ml-auto h-5 w-16 !rounded-full" />
            </div>
          ))}
        </div>
      ) : sorted.length === 0 ? (
        emptyNode
      ) : isMobile ? (
        <ul className="divide-y divide-line">
          {rows.map((row, i) => {
            const k = getKey(row, i);
            const cols = columns.filter((c) => !c.hideOnMobile);
            const primary = cols.find((c) => c.primary) || cols[0];
            const rest = cols.filter((c) => c !== primary);
            return (
              <li key={k} className={cx('p-3', selected.has(k) && 'bg-brand-soft/60')}>
                <div className="flex items-start gap-3">
                  {selectable && (
                    <input type="checkbox" className="mt-1 size-4" checked={selected.has(k)} onChange={() => toggleRow(k)} aria-label="Select row" />
                  )}
                  <div className={cx('min-w-0 flex-1', onRowClick && 'cursor-pointer')} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                    <div className="font-medium text-ink">{primary.render ? primary.render(row) : textOf(get(primary, row))}</div>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                      {rest.map((c) => (
                        <div key={c.key} className="contents">
                          <dt className="text-ink-3">{c.header}</dt>
                          <dd className="min-w-0 break-words text-right text-ink-2">{c.render ? c.render(row) : textOf(get(c, row)) || '-'}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  {rowActions && <RowMenu actions={rowActions(row)} />}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            {caption && <caption className="sr-only">{caption}</caption>}
            <thead>
              <tr className="border-b border-line bg-surface-2/60 text-left text-xs font-semibold text-ink-2">
                {selectable && (
                  <th scope="col" className="w-10 px-3 py-2.5">
                    <input type="checkbox" className="size-4" checked={allOnPage} onChange={togglePage} aria-label="Select all rows on this page" />
                  </th>
                )}
                {visibleCols.map((c) => {
                  const active = sort.key === c.key;
                  const sortable = c.sortable !== false && !server;
                  return (
                    <th key={c.key} scope="col" aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                      className={cx('whitespace-nowrap px-3 py-2.5', c.align === 'right' && 'text-right', c.className)}>
                      {sortable ? (
                        <button type="button" onClick={() => toggleSort(c.key)}
                          className={cx('inline-flex items-center gap-1 rounded-sm hover:text-ink', active && 'text-ink', c.align === 'right' && 'flex-row-reverse')}>
                          {c.header}
                          {active
                            ? (sort.dir === 'asc' ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />)
                            : <ChevronsUpDown size={13} aria-hidden="true" className="opacity-50" />}
                        </button>
                      ) : c.header}
                    </th>
                  );
                })}
                {rowActions && <th scope="col" className="w-12 px-3 py-2.5"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, i) => {
                const k = getKey(row, i);
                return (
                  <tr key={k}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cx('transition-colors hover:bg-surface-2/70', onRowClick && 'cursor-pointer', selected.has(k) && 'bg-brand-soft/60')}>
                    {selectable && (
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" className="size-4" checked={selected.has(k)} onChange={() => toggleRow(k)} aria-label="Select row" />
                      </td>
                    )}
                    {visibleCols.map((c) => (
                      <td key={c.key} className={cx('px-3 py-2.5 text-ink-2', c.align === 'right' && 'tnum text-right', c.className)}>
                        {c.render ? c.render(row) : textOf(get(c, row)) || '-'}
                      </td>
                    ))}
                    {rowActions && (
                      <td className="px-3 py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <RowMenu actions={rowActions(row)} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && sorted.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2.5 text-sm text-ink-3">
          <p className="tnum" aria-live="polite">
            {start + 1}-{Math.min(start + (server ? sorted.length : pageSize), totalCount)} of {totalCount}
            {!server && sorted.length !== data.length && ` (filtered from ${data.length})`}
          </p>
          <div className="flex items-center gap-3">
            <label className="hidden items-center gap-2 sm:flex">
              Rows
              <select value={pageSize} onChange={(e) => changePageSize(Number(e.target.value))}
                className="h-8 rounded-control border border-line-strong bg-surface px-2 text-sm text-ink focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20">
                {[...new Set([...PAGE_SIZES, pageSize])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <nav className="flex items-center gap-1" aria-label="Pagination">
              <Button variant="secondary" size="sm" className="!px-2" aria-label="Previous page" disabled={safePage <= 1} onClick={() => goPage(safePage - 1)}>
                <ChevronLeft size={16} />
              </Button>
              <span className="tnum min-w-16 text-center text-ink-2">Page {safePage} / {pages}</span>
              <Button variant="secondary" size="sm" className="!px-2" aria-label="Next page" disabled={safePage >= pages} onClick={() => goPage(safePage + 1)}>
                <ChevronRight size={16} />
              </Button>
            </nav>
          </div>
        </div>
      )}
    </section>
  );
}
