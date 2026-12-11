import {createContext, useContext, useEffect, useRef} from 'react';

export const PageRefresh = createContext(0);
export const usePageRefresh = () => useContext(PageRefresh);

// Run an existing read/update of displayed data only on an explicit pull.
// Mount, sign-in, navigation and form state keep their normal lifecycles.
export function useOnPageRefresh(refresh: () => void) {
  const version = usePageRefresh();
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    refresh();
  }, [version, refresh]);
}
