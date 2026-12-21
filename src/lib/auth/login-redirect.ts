/**
 * Where to send an unauthenticated request.
 *
 * Must NOT be `/auth/signin?...`: Qwik City's client fetches `<redirect target>/q-data.json` when a SPA navigation is redirected, which turns that into `/auth/signin/q-data.json`. Auth.js reads the last segment as a provider id and logs `Provider with id "q-data.json" not found`. `/login` is the configured `pages.signIn`, so it is where Auth.js would redirect anyway.
 */
export const loginRedirectPath = (pathname: string): string => `/login?callbackUrl=${encodeURIComponent(pathname)}`;
