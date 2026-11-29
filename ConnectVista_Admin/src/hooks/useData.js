import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../services/api';

/**
 * Run an async loader on mount / when deps change.
 * Returns { data, loading, error, reload }. Stale responses are ignored.
 */
export function useAsync(loader, deps = [], { toastError = true, initial = null } = {}) {
  const [state, setState] = useState({ data: initial, loading: true, error: null });
  const seq = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const run = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      if (id === seq.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (id !== seq.current) return;
      const message = getErrorMessage(err, 'Failed to load data.');
      setState((s) => ({ ...s, loading: false, error: message }));
      if (toastError && err?.response?.status !== 401) toast.error(message, { id: message });
    }
  }, [toastError]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, deps);

  return { ...state, reload: run };
}

export function useDebounced(value, delay = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}
