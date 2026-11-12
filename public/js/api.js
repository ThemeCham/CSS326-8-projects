// Attach the signed-in user's token to same-origin API requests.
(function () {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const requestUrl = typeof input === 'string' ? input : input.url;
    const url = new URL(requestUrl, window.location.href);
    const isSameOrigin = url.origin === window.location.origin;
    const isAuthRequest = url.pathname === '/auth/login' || url.pathname === '/auth/register';

    if (!isSameOrigin || isAuthRequest) return originalFetch(input, init);

    const token = localStorage.getItem('authToken');
    if (!token) return originalFetch(input, init);

    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init.headers || {}).forEach((value, key) => headers.set(key, value));
    headers.set('Authorization', `Bearer ${token}`);
    return originalFetch(input, { ...init, headers });
  };
})();
