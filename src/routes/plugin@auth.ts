import { customFetch } from '@auth/core';
import { QwikAuth$ } from '@auth/qwik';
import type { RequestHandler } from '@builder.io/qwik-city';
import { isServer } from '@builder.io/qwik/build';
import Cloudflare from '~/lib/auth/cloudflare-provider';
import { accountToCloudflareTokenSet, refreshCloudflareTokenSet, SESSION_JWT_KEY } from '~/lib/auth/cloudflare-token';
import { ServerTiming } from '~/routes/plugin@00-server-timing';
import { setIssueContext } from '~/lib/tracing';

// Qwik doesn't know `QwikAuth$` is server-only, so without the `isServer` branch its callback and everything it imports end up in the browser's build
const auth = QwikAuth$(({ platform, sharedMap, url, cookie }) => {
	// Auth.js refuses every request, including the session lookup on each page, with a "server configuration" error while the callback URL cookie isn't an http(s) URL (seen in production with the value wrapped in quotes)
	const badCookie = isServer
		? ['__Secure-authjs.callback-url', 'authjs.callback-url'].find((name) => {
				const value = cookie.get(name)?.value;
				if (!value) return false;

				// The same test as `assertConfig` in `@auth/core/lib/utils/assert.js`
				try {
					return !/^https?:/.test(new URL(value, value.startsWith('/') ? url.origin : undefined).protocol);
				} catch {
					return true;
				}
			})
		: undefined;
	if (badCookie) {
		console.warn(`Discarding the unusable ${badCookie} cookie`);
		cookie.set(badCookie, 'deleted', { path: '/', secure: true, maxAge: 0 });
	}

	return isServer
		? {
				// Looking for it under another name means the bad cookie is never read
				cookies: badCookie ? { callbackUrl: { name: 'authjs.callback-url.replacement' } } : undefined,
				providers: [
					{
						...Cloudflare({
							clientId: platform.env.CF_OAUTH_ID,
							clientSecret: platform.env.CF_OAUTH_SECRET,
						}),
						// Signing in calls Cloudflare's OAuth server, and each call is timed under the last part of its path
						[customFetch]: (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ServerTiming.wrap(sharedMap, `oauth-${new URL(input instanceof Request ? input.url : input).pathname.split('/').pop()}`, () => fetch(input, init)),
					},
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
							const current = token.cloudflare;
							const refreshed = await ServerTiming.wrap(sharedMap, 'token-refresh', () => refreshCloudflareTokenSet(current, platform.env.CF_OAUTH_ID, platform.env.CF_OAUTH_SECRET));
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

export const { useSession, useSignIn, useSignOut } = auth;

export const onRequest: RequestHandler = async (event) => {
	// Not `wrap`: on `/auth/*` the response is sent from inside, and only a started timer is still counted then
	ServerTiming.start(event, 'auth');
	await auth.onRequest(event);
	ServerTiming.stop(event, 'auth');
};
