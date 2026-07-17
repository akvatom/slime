const apiCache = new Map();

export function clearApiCache() {
    apiCache.clear();
}

export function clearCacheKey(key) {
    apiCache.delete(key);
}

export function clearCacheByPrefix(prefix) {
    for (const key of apiCache.keys()) {
        if (key.startsWith(prefix)) {
            apiCache.delete(key);
        }
    }
}

export async function cachedRequest(cacheKey, requestFn, options = {}) {
    const { force = false } = options;

    if (!force && apiCache.has(cacheKey)) {
        return apiCache.get(cacheKey);
    }

    const data = await requestFn();
    apiCache.set(cacheKey, data);

    return data;
}