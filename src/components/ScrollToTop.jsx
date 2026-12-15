import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

function ScrollToTop() {
  const location = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    if (navigationType === 'POP') return;
    window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
  }, [location.key, navigationType]);

  return null;
}

export default ScrollToTop;
