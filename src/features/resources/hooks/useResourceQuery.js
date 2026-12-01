import { useCallback, useEffect, useRef, useState } from 'react';

export default function useResourceQuery(request, requestKey, { delay = 0, onError } = {}) {
  const requestRef = useRef(request);
  const onErrorRef = useRef(onError);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  requestRef.current = request;
  onErrorRef.current = onError;

  const retry = useCallback(() => {
    setRefreshKey((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const result = await requestRef.current(controller.signal);
        if (active && !controller.signal.aborted) setData(result);
      } catch (requestError) {
        if (active && !controller.signal.aborted) {
          setError(requestError?.message || 'The requested information could not be loaded.');
          onErrorRef.current?.(requestError);
        }
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }, delay);

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [requestKey, refreshKey, delay]);

  return { data, loading, error, retry };
}
