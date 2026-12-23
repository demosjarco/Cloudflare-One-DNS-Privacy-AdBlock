import type { Cookie } from '@builder.io/qwik-city';

const COOKIE_NAMES = ['__Secure-authjs.callback-url', 'authjs.callback-url'];

/**
 * Auth.js refuses every request, including the session lookup on each page, with a "server configuration" error while the callback URL cookie isn't an http(s) URL (seen in production with the value wrapped in quotes).
 * Returns the name of that cookie if the request carries a bad one.
 */
export function invalidCallbackUrlCookie(cookie: Cookie, origin: string) {
	return COOKIE_NAMES.find((name) => {
		const value = cookie.get(name)?.value;
		if (!value) return false;

		// The same test as `assertConfig` in `@auth/core/lib/utils/assert.js`
		try {
			return !/^https?:/.test(new URL(value, value.startsWith('/') ? origin : undefined).protocol);
		} catch {
			return true;
		}
	});
}

/**
 * Auth.js config that looks for the callback URL under another name, so the bad cookie is never read
 */
export const ignoreCallbackUrlCookie = { callbackUrl: { name: 'authjs.callback-url.replacement' } };
