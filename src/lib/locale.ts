import { baseLocale, locales } from '../../project.inlang/settings.json' with { type: 'json' };

/** `undefined` for what isn't a language, like `*` or `en_US`. `Intl` throws on those */
function parseTag(tag: string) {
	try {
		return new Intl.Locale(tag);
	} catch {
		return undefined;
	}
}

function findTranslation(tag: string) {
	return locales.find((locale) => locale.toLowerCase() === tag.toLowerCase());
}

/**
 * Picks the languages for a request from its `Accept-Language` header.
 * `messages` is the first one asked for that this app is translated to: as asked (`zh-CN`), else its base language (`de` for `de-AT`), and the app's own default when none is. `formatting` is the first one asked for at all, as dates can be written in any language.
 */
export function negotiateLocale(acceptLanguage: string | null) {
	const requested = (acceptLanguage ?? '')
		.split(',')
		.map((entry) => {
			const [tag = '', ...params] = entry.split(';').map((part) => part.trim());
			const quality = params.find((param) => /^q=/i.test(param))?.slice(2);
			return { tag, base: parseTag(tag)?.language, quality: quality === undefined ? 1 : Number(quality) };
		})
		// `q=0` means "not this one"
		.filter((language): language is typeof language & { base: string } => language.base !== undefined && language.quality > 0)
		.sort((a, b) => b.quality - a.quality);

	return {
		messages: requested.map(({ tag, base }) => findTranslation(tag) ?? findTranslation(base)).find((locale) => locale !== undefined) ?? baseLocale,
		formatting: requested[0]?.tag ?? baseLocale,
	};
}
