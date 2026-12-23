import type { RequestEvent } from '@builder.io/qwik-city';
import { renderToStream, type RenderToStreamOptions } from '@builder.io/qwik/server';
import { manifest } from '@qwik-client-manifest';
import Root from './root';
import { THEME_COOKIE_NAME, themePreferenceSchema } from './components/theme-toggle/theme-shared';

export default function (opts: RenderToStreamOptions) {
	// Rendering `data-mode` server-side for an explicit light/dark choice means the client-side sync script
	// (src/root.tsx) only has to handle the "system" case - no flash either way.
	// This renders outside any loader, so the request event comes from the server data Qwik City passes to the render
	const requestEvent = (opts.serverData?.['qwikcity'] as { ev?: RequestEvent } | undefined)?.ev;
	const themePreference = themePreferenceSchema.parse(requestEvent?.cookie.get(THEME_COOKIE_NAME)?.value);

	return renderToStream(<Root />, {
		manifest,
		...opts,
		// Use container attributes to set attributes on the html tag.
		containerAttributes: {
			lang: (opts.serverData?.['locale'] as string | undefined) ?? 'en-us',
			'data-theme-preference': themePreference,
			...(themePreference === 'system' ? {} : { 'data-mode': themePreference }),
			...opts.containerAttributes,
		},
	});
}
