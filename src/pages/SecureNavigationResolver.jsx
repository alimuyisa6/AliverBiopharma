import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { resolveSecureNavigationToken } from '../api/client';

export default function SecureNavigationResolver() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    resolveSecureNavigationToken(token)
      .then((result) => {
        if (!active) return;
        const destination = result?.destination;
        if (typeof destination !== 'string' || !destination.startsWith('/') || destination.startsWith('//')) {
          setFailed(true);
          return;
        }
        navigate(destination, { replace: true });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [token, navigate]);

  return (
    <section className="flex min-h-[55vh] w-full items-center justify-center px-5 py-12">
      <div className="w-full max-w-lg rounded-2xl bg-white px-7 py-9 text-center shadow-sm">
        {failed ? (
          <>
            <h1 className="text-2xl font-extrabold text-primary-950">This link is no longer available</h1>
            <p className="mt-3 text-sm leading-7 text-slate-600">The link may have expired, your session may have ended, or this resource may no longer be available.</p>
            <button type="button" onClick={() => navigate('/resources', { replace: true })} className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary-800 px-5 py-3 text-sm font-bold text-white transition hover:bg-primary-900">Browse resources</button>
          </>
        ) : (
          <>
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-primary-100 border-t-primary-800" aria-hidden="true" />
            <h1 className="mt-5 text-xl font-extrabold text-primary-950">Securing your resource</h1>
            <p className="mt-2 text-sm leading-7 text-slate-600">Verifying your account and active session.</p>
          </>
        )}
      </div>
    </section>
  );
}
