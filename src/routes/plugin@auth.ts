import { QwikAuth$ } from '@auth/qwik';
import { isServer } from '@builder.io/qwik/build';
import Cloudflare from '~/lib/auth/cloudflare-provider';
import { ignoreCallbackUrlCookie, invalidCallbackUrlCookie } from '~/lib/auth/callback-url-cookie';
import { accountToCloudflareTokenSet, refreshCloudflareTokenSet, SESSION_JWT_KEY } from '~/lib/auth/cloudflare-token';
import { setIssueContext } from '~/lib/tracing';

// Qwik doesn't know `QwikAuth$` is server-only, so without the `isServer` branch its callback and everything it imports end up in the browser's build
export const { onRequest, useSession, useSignIn, useSignOut } = QwikAuth$(({ platform, sharedMap, request, url, cookie }) => {
	// A cookie Auth.js can't accept would otherwise fail every request from that browser until it expired
	const badCookie = isServer ? invalidCallbackUrlCookie(request.headers.get('cookie'), url.origin) : undefined;
	if (badCookie) {
		console.warn(`Discarding the unusable ${badCookie} cookie`);
		cookie.set(badCookie, 'deleted', { path: '/', secure: true, maxAge: 0 });
	}

	return isServer
		? {
				cookies: badCookie ? ignoreCallbackUrlCookie : undefined,
				providers: [
					Cloudflare({
						clientId: platform.env.CF_OAUTH_ID,
						clientSecret: platform.env.CF_OAUTH_SECRET,
					}),
				],
				callbacks: {
					async jwt({ token, account }) {
						// Runs on sign-in and on every authenticated request (qwik-auth's `onRequest` resolves the session each time), so this is the earliest point with the decoded token - no second JWT decrypt just for tracing.
						// With no adapter, auth.js sets the JWT `sub` to a fresh `crypto.randomUUID()` on every sign-in (see `getUserAndAccount` in `@auth/core/lib/actions/callback/oauth/callback.js`) - not a Cloudflare id, but a stable session id for the life of this login.
						// `user.id` is set from `GET /user` in `useCurrentUser` (`~/routes/layout.tsx`) instead, only when the `user-details.read` scope allows it.
						setIssueContext(platform, { sessionId: token.sub });

						// Initial sign-in: stash the token set issued for the Zero Trust API calls this app makes on the user's behalf.
						if (account?.provider === 'cloudflare') {
							token.cloudflare = accountToCloudflareTokenSet(account);
							sharedMap.set(SESSION_JWT_KEY, token);
							return token;
						}

						// Subsequent requests: refresh proactively once we're within 60s of expiry.
						if (token.cloudflare && token.cloudflare.expiresAt - 60 < Math.floor(Date.now() / 1000)) {
							const refreshed = await refreshCloudflareTokenSet(token.cloudflare, platform.env.CF_OAUTH_ID, platform.env.CF_OAUTH_SECRET);
							// Refresh failed (e.g. revoked/expired refresh token) - drop the dead token set rather than keep serving a stale one.
							token.cloudflare = refreshed;
						}

						// A refresh above only reaches the browser via this response's `Set-Cookie` - the request still carries the old JWT, so loaders/actions must read this one (see `readSessionToken`), not decode the request cookie.
						sharedMap.set(SESSION_JWT_KEY, token);
						return token;
					},
				},
				// debug: true,
				logger: {
					// Only debug log if not production
					// debug: console.debug,
					// Keep the following to use nice console log separation
					warn: console.warn,
					error: console.error,
				},
				pages: {
					// All of them, as Auth.js's own are left out of the build (see `~/lib/auth/unused/pages`)
					signIn: '/login/',
					signOut: '/',
					verifyRequest: '/login/',
					error: '/login/error/',
				},
				secret: platform.env.AUTH_SECRET,
				session: {
					strategy: 'jwt',
				},
				trustHost: true,
			}
		: { providers: [] };
});
