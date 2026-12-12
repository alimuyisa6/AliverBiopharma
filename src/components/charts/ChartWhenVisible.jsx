import { useEffect, useRef, useState } from 'react';

export default function ChartWhenVisible({ children }) {
  const hostRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = hostRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '180px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return <div ref={hostRef} className={`ab-chart-visibility-shell ${visible ? 'is-visible' : ''}`}>
    {visible ? children : <div className="flex min-h-48 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-5" aria-hidden="true" />}
  </div>;
}
