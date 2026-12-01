export function runResourceQueryTask({ request, onSuccess, onError, onSettled, delay = 0 }) {
  let active = true;
  let timer;

  const cancel = () => {
    active = false;
    clearTimeout(timer);
  };

  timer = setTimeout(async () => {
    try {
      const result = await request();
      if (active) onSuccess?.(result);
    } catch (error) {
      if (active) onError?.(error);
    } finally {
      if (active) onSettled?.();
    }
  }, Math.max(0, Number(delay) || 0));

  return cancel;
}
