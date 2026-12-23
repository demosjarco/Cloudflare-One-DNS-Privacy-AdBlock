import { baseLocale, locales } from '../../project.inlang/settings.json' with { type: 'json' };

/** The language and script of a tag, `undefined` for one that isn't a language (`*`, `en_US`). It's what decides which translation someone can read: `de-AT` is written like `de`, `zh-HK` like `zh-TW` and plain `zh` like `zh-CN` */
function writtenAs(tag: string) {
	try {
		const { language, script } = new Intl.Locale(tag).maximize();
		return `${language}-${script}`;
	} catch {
		return undefined;
	}
}

/**
 * Picks the languages for a request from its `Accept-Language` header.
 * `messages` is the first one asked for that this app is translated to. `formatting` is the first one asked for at all, as dates can be written in any language.
 */
export function negotiateLocale(acceptLanguage: string | null) {
	const requested = (acceptLanguage ?? '')
		.split(',')
		.map((entry) => {
			const [tag = '', ...params] = entry.split(';').map((part) => part.trim());
			const quality = params.find((param) => /^q=/i.test(param))?.slice(2);
			return { tag, script: writtenAs(tag), quality: quality === undefined ? 1 : Number(quality) };
		})
		// `q=0` means "not this one"
		.filter(({ script, quality }) => script !== undefined && quality > 0)
		.sort((a, b) => b.quality - a.quality);

	return {
		messages: requested.map(({ script }) => locales.find((locale) => writtenAs(locale) === script)).find((locale) => locale !== undefined) ?? baseLocale,
		formatting: requested[0]?.tag ?? baseLocale,
	};
}
