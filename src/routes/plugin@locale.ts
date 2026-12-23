import type { RequestHandler } from '@builder.io/qwik-city';
import { negotiateLocale } from '~/lib/locale';

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore this gets generated automatically later in the build process
import { assertIsLocale, cookieMaxAge, cookieName, getServerAsyncLocalStorage, overwriteServerAsyncLocalStorage } from '~/paraglide/runtime';

/** Sets the language of everything after it: qwik's `locale()` for dates and `<html lang>`, and Paraglide's for the messages */
export const onRequest: RequestHandler = async ({ platform, request, cookie, url, locale, next }) => {
	const { messages, formatting } = negotiateLocale((platform.request ?? request).headers.get('Accept-Language'));
	locale(formatting);

	// What the browser renders later on (in-app navigation, dialogs) reads its language from this cookie, and is in English without it
	if (cookie.get(cookieName)?.value !== messages) cookie.set(cookieName, messages, { path: '/', maxAge: cookieMaxAge, sameSite: 'lax', secure: url.protocol === 'https:' });

	// Not `setLocale()`: on the server that's one variable for every request an isolate handles, so visitors would get each other's language
	if (!getServerAsyncLocalStorage()) {
		const { AsyncLocalStorage } = await import('node:async_hooks');
		// Checked again, as another request may have got here first. Replacing its storage would lose its language
		if (!getServerAsyncLocalStorage()) overwriteServerAsyncLocalStorage(new AsyncLocalStorage());
	}
	await getServerAsyncLocalStorage()!.run({ locale: assertIsLocale(messages), origin: url.origin }, next);
};
