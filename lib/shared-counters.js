export function createSharedCounterClient({ url, token, fetchImpl = globalThis.fetch }) {
  return async function incrementSharedCounter(key, windowSeconds, amount = 1) {
    if (!url || !token) throw new Error('Shared counter Redis configuration is unavailable');
    if (typeof fetchImpl !== 'function') throw new Error('Shared counter fetch implementation is unavailable');
    if (typeof key !== 'string' || !key.trim() || key.length > 512) throw new Error('A valid shared counter key is required');

    const ttl = Number(windowSeconds);
    if (!Number.isInteger(ttl) || ttl < 1 || ttl > 86400) throw new Error('Shared counter expiry must be between 1 and 86400 seconds');

    const increment = Number(amount);
    if (!Number.isSafeInteger(increment) || increment < 1 || increment > 1000000) throw new Error('Shared counter increment must be between 1 and 1000000');

    const endpoint = `${String(url).replace(/\\/+$/, '')}/pipeline`;
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([
        increment === 1 ? ['INCR', key] : ['INCRBY', key, String(increment)],
        ['EXPIRE', key, String(ttl), 'NX']
      ])
    });

    if (!response.ok) throw new Error(`Shared counter Redis request failed with status ${response.status}`);

    const results = await response.json();
    if (!Array.isArray(results) || results.length !== 2) throw new Error('Shared counter Redis returned an invalid response');
    if (results.some((result) => result?.error)) throw new Error('Shared counter Redis command failed');

    const count = Number(results[0]?.result);
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Shared counter Redis returned an invalid count');

    return count;
  };
}

export const incrementSharedCounter = createSharedCounterClient({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN
});
