import { useEffect, useState } from 'react';

function readVariable(name) {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

function readTheme() {
  return {
    series: ['--color-primary-700', '--color-primary-500', '--color-secondary-700', '--color-primary-800', '--color-secondary-900'].map(readVariable),
    text: readVariable('--color-foreground'),
    muted: readVariable('--color-muted'),
    main: readVariable('--color-foreground'),
    border: readVariable('--color-border'),
    subtleBorder: readVariable('--color-border'),
    surface: readVariable('--color-surface'),
    success: readVariable('--color-success'),
    danger: readVariable('--color-danger')
  };
}

export default function useChartTheme() {
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    const update = () => setTheme(readTheme());

    const htmlObserver = new MutationObserver(update);
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    });

    const bodyObserver = new MutationObserver(update);
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    return () => {
      htmlObserver.disconnect();
      bodyObserver.disconnect();
    };
  }, []);

  return theme;
}
