import { useEffect, useState } from 'react';
import { api } from '../api';

/** The sub-account's industry (null until known): the last answer is kept for the first paint. */
export function useIndustryKey(on: boolean, locationId: string): string | null {
  const key = `pghl.industry.${locationId}`;
  const read = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const [v, setV] = useState<string | null>(read);
  useEffect(() => {
    if (!on) return;
    setV(read());
    let off = false;
    api
      .get<{ industry: string | null }>('/api/industry')
      .then((r) => {
        if (off) return;
        setV(r.industry);
        try {
          if (r.industry) localStorage.setItem(key, r.industry);
          else localStorage.removeItem(key);
        } catch {
          /* private window: asked again next time */
        }
      })
      .catch(() => {});
    return () => void (off = true);
  }, [on, locationId]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
