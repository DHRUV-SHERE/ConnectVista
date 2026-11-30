import { useCallback, useMemo, useState } from 'react';
import { useAsync } from './useData';

const clean = (obj) => Object.fromEntries(
  Object.entries(obj).filter(([k, v]) => !k.startsWith('_') && v !== undefined && v !== null && v !== '' && v !== 'all')
);

/** Accept an axios response ({data: body}) or an already-unwrapped body. */
const toBody = (r) => (r && (r.pagination || Array.isArray(r.data)) ? r : r?.data || {});

/**
 * Server-driven paginated list.
 * fetcher(params) -> axios response or body shaped { data:[], pagination:{ total, page, limit, pages } }.
 * `filters` is a plain object; empty / 'all' values and keys starting with '_' (local-only, still part of the
 * reset key) are dropped. Changing filters, search or page size
 * returns to page 1 without a duplicate request.
 * Spread `tableProps` into <DataTable />.
 */
export function useServerList(fetcher, filters = {}, { limit: initialLimit = 20, initialQuery = '', toastError = true } = {}) {
  const [query, setQuery] = useState(initialQuery);
  const [limit, setLimit] = useState(initialLimit);
  const key = JSON.stringify([filters, query, limit]);
  const [pg, setPg] = useState({ key, page: 1 });
  const page = pg.key === key ? pg.page : 1;

  const res = useAsync(async () => {
    const body = toBody(await fetcher(clean({ ...filters, search: query.trim() || undefined, page, limit })));
    return { rows: body.data || [], pagination: body.pagination || null, body };
  }, [key, page], { toastError });

  const total = res.data?.pagination?.total ?? res.data?.rows?.length ?? 0;
  const rows = useMemo(() => res.data?.rows || [], [res.data]);
  const onPageChange = useCallback((p) => setPg({ key, page: p }), [key]);
  const onPageSizeChange = useCallback((n) => setLimit(n), []);

  // Every row matching the current search + filters (pages of 100, capped) for CSV export
  const fetchAll = useCallback(async () => {
    const all = [];
    const MAX_ROWS = 5000;
    for (let p = 1; all.length < MAX_ROWS; p += 1) {
      const body = toBody(await fetcher(clean({ ...filters, search: query.trim() || undefined, page: p, limit: 100 })));
      const batch = body.data || [];
      all.push(...batch);
      const pages = body.pagination?.pages ?? 1;
      if (!batch.length || p >= pages) break;
    }
    return all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fetcher]);

  const tableProps = {
    data: rows,
    loading: res.loading,
    server: { total, page, pageSize: limit, query, onPageChange, onPageSizeChange, onQueryChange: setQuery, fetchAll },
  };

  return { rows, total, body: res.data?.body, loading: res.loading, error: res.error, reload: res.reload, query, tableProps };
}
