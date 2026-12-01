import { useCallback, useEffect, useRef, useState } from 'react';
import { runResourceQueryTask } from './resourceQueryTask';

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
    setLoading(true);
    setError(null);

    return runResourceQueryTask({
      request: () => requestRef.current(),
      delay,
      onSuccess: setData,
      onError: (requestError) => {
        setError(requestError?.message || 'The requested information could not be loaded.');
        onErrorRef.current?.(requestError);
      },
      onSettled: () => setLoading(false)
    });
  }, [requestKey, refreshKey, delay]);

  return { data, loading, error, retry };
}
