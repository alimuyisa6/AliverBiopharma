const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loadingPromise = null;

export function loadTurnstile(timeoutMs = 30000) {
  if (typeof window !== 'undefined' && window.turnstile?.render) return Promise.resolve(window.turnstile);
  if (loadingPromise) return loadingPromise;

  loadingPromise = new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-aliver-turnstile]');
    let createdScript = false;
    let settled = false;
    let pollTimer = null;
    let timeoutTimer = null;

    const cleanup = () => {
      if (pollTimer) clearInterval(pollTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (script) {
        script.removeEventListener('load', checkReady);
        script.removeEventListener('error', handleError);
      }
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) {
        if (script?.hasAttribute('data-aliver-turnstile') && !window.turnstile?.render) script.remove();
        loadingPromise = null;
        reject(error);
      } else {
        resolve(window.turnstile);
      }
    };

    const checkReady = () => {
      if (window.turnstile?.render) finish();
    };

    const handleError = () => {
      if (script) script.dataset.loadFailed = 'true';
      finish(new Error('Cloudflare security verification could not load.'));
    };

    if (!script) {
      script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.dataset.aliverTurnstile = 'true';
      createdScript = true;
    } else if (script.src !== TURNSTILE_SCRIPT_URL) {
      finish(new Error('A conflicting Turnstile script is already installed.'));
      return;
    }

    script.addEventListener('load', checkReady);
    script.addEventListener('error', handleError);
    pollTimer = setInterval(checkReady, 100);
    timeoutTimer = setTimeout(() => finish(new Error('Cloudflare security verification is taking too long to load. Please retry.')), timeoutMs);

    if (window.turnstile?.render) checkReady();
    else if (createdScript) document.head.appendChild(script);
  });

  return loadingPromise;
}
