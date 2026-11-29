import { useEffect, useRef, useState } from 'react';
import { loadTurnstile } from '../utils/turnstile';

const TURNSTILE_SITE_KEY = '0x4AAAAAADknPpI_XcH1KfPe';

export default function TurnstileWidget({
  onTokenChange,
  className = 'mx-auto flex min-h-[4.5rem] w-full items-center justify-center',
  disabled = false
}) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    let cancelled = false;
    let api = null;
    loadTurnstile()
      .then((turnstileApi) => {
        if (cancelled || !containerRef.current) return;
        api = turnstileApi;
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          retry: 'auto',
          'retry-interval': 8000,
          'refresh-expired': 'auto',
          callback: (token) => {
            if (!cancelled) {
              setReady(true);
              setError('');
              onTokenChangeRef.current?.(token || '');
            }
          },
          'expired-callback': () => {
            setReady(false);
            onTokenChangeRef.current?.('');
          },
          'error-callback': () => {
            setReady(false);
            setError('The security check encountered a temporary problem.');
            onTokenChangeRef.current?.('');
            return true;
          }
        });
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message || 'Security verification could not load.');
      });
    return () => {
      cancelled = true;
      if (api && widgetIdRef.current !== null) {
        try { api.remove(widgetIdRef.current); } catch {}
      }
      widgetIdRef.current = null;
      setReady(false);
      onTokenChangeRef.current?.('');
    };
  }, []);

  useEffect(() => {
    if (!disabled || !window.turnstile || widgetIdRef.current === null) return;
    try { window.turnstile.reset(widgetIdRef.current); } catch {}
    setReady(false);
    onTokenChangeRef.current?.('');
  }, [disabled]);

  return (
    <div className="w-full">
      <div ref={containerRef} className={className} aria-busy={!ready} aria-label="Security verification" />
      {error && <p className="mt-2 text-center text-xs text-red-700" role="alert">{error}</p>}
    </div>
  );
}
