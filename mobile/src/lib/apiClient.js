import { getAccessToken, refreshSession } from "./session";

/**
 * Drop-in replacement for fetch() for every route that needs a login.
 * - adds the Authorization header itself (screens no longer touch tokens)
 * - on 401: silently gets a fresh token and retries the request ONCE
 * - if the session is truly dead, the 401 response is returned and the
 *   user has already been sent to the login screen
 */
export const authFetch = async (url, options = {}) => {
  const send = (token) =>
    fetch(url, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    });

  const usedToken = getAccessToken();
  const response = await send(usedToken);
  if (response.status !== 401) return response;

  // Another request may already have refreshed while ours was in flight.
  const latest = getAccessToken();
  if (latest && latest !== usedToken) return send(latest);

  const result = await refreshSession(); // throws on network trouble
  if (result !== "ok") return response;

  return send(getAccessToken());
};
