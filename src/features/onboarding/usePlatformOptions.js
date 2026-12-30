import { useEffect, useState } from 'react';

export function usePlatformOptions(loadOptions) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    loadOptions()
      .then((result) => {
        if (active) setOptions(Array.isArray(result?.options) ? result.options : []);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadOptions]);

  return { options, loading, error };
}

export function navigateToPlatformOption(option, location, navigate) {
  const target = new URL(option.destination, window.location.origin);
  const referralCode = new URLSearchParams(location.search).get('ref') || location.state?.referralCode;

  if (referralCode && (target.pathname === '/register' || target.pathname.startsWith('/onboarding'))) {
    target.searchParams.set('ref', referralCode);
  }

  navigate(target.pathname + target.search + target.hash, {
    state: { ...(location.state || {}), referralCode }
  });
}