import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getInfoSectionHtml } from '../api/client';

export default function ServerRenderedInfoPage({ section }) {
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    getInfoSectionHtml(section)
      .then((result) => {
        if (!active) return;
        setPage(result);
        document.title = result.title || 'AliverBiopharm';
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [section]);

  if (loading) {
    return <section className="grid min-h-[55vh] content-center justify-items-center gap-4 bg-background px-5 py-16" aria-busy="true"><span className="h-9 w-9 animate-spin rounded-full border-4 border-primary-200 border-t-primary-700" /><p className="text-sm text-muted">Loading page content…</p></section>;
  }

  if (failed || !page?.html) {
    return <section className="grid min-h-[55vh] content-center justify-items-center gap-4 bg-background px-5 py-16 text-center"><h1 className="text-2xl font-extrabold text-primary-900">Page unavailable</h1><p className="max-w-lg text-sm leading-7 text-muted">We could not load this page. Please try again shortly.</p><Link to="/" className="font-semibold text-primary-700 underline underline-offset-4">Return home</Link></section>;
  }

  return <div className="w-full" dangerouslySetInnerHTML={{ __html: page.html }} />;
}
