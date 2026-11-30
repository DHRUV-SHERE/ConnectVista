import { useEffect } from 'react';

const SUFFIX = 'ConnectVista Admin';

/** Sets the browser tab title to "<title> - ConnectVista Admin" while the calling page is mounted. */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} - ${SUFFIX}` : SUFFIX;
    return () => { document.title = SUFFIX; };
  }, [title]);
}
