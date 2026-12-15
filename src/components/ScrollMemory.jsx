import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const STORAGE_KEY = 'aliver-scroll-positions';

function readPositions() {
  try {
    return new Map(JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]'));
  } catch {
    return new Map();
  }
}

function ScrollMemory() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef(readPositions());

  useLayoutEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    const routeKey = location.key || 'default';

    if (navigationType === 'POP') {
      const savedPosition = positions.current.get(routeKey) || 0;
      window.scrollTo({ left: 0, top: savedPosition, behavior: 'instant' });
    }

    return () => {
      positions.current.set(routeKey, window.scrollY);
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...positions.current.entries()]));
      } catch {
      }
    };
  }, [location.key, navigationType]);

  return null;
}

export default ScrollMemory;
