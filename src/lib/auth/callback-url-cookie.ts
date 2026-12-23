const COOKIE_NAMES = ['__Secure-authjs.callback-url', 'authjs.callback-url'];

/**
 * Auth.js refuses every request, including the session lookup on each page, with a "server configuration" error while the callback URL cookie isn't an http(s) URL (seen in production with the value wrapped in quotes).
 * Returns the name of that cookie if the request carries a bad one.
 */
export function invalidCallbackUrlCookie(cookieHeader: string | null, origin: string) {
	for (const name of COOKIE_NAMES) {
		// Like Auth.js, only the first cookie of a name counts
		const raw = cookieHeader
			?.split(';')
			.map((part) => part.trim())
			.find((part) => part.startsWith(`${name}=`))
			?.slice(name.length + 1);
		if (!raw) continue;

		let value = raw;
		try {
			value = decodeURIComponent(raw);
		} catch {
			// Auth.js keeps the raw value too
		}

		// The same test as `assertConfig` in `@auth/core/lib/utils/assert.js`
		try {
			if (/^https?:/.test(new URL(value, value.startsWith('/') ? origin : undefined).protocol)) continue;
		} catch {
			// Not a URL at all
		}
		return name;
	}
	return undefined;
}

/**
 * Auth.js config that looks for the callback URL under another name, so the bad cookie is never read
 */
export const ignoreCallbackUrlCookie = { callbackUrl: { name: 'authjs.callback-url.replacement' } };
