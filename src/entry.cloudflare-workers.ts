import type { EnvVars } from '~/types';
import { fetch as assetFetch } from './entry.cloudflare-pages';

export default {
	/**
	 * @link https://qwik.dev/docs/deployments/cloudflare-pages/#cloudflare-pages-entry-middleware
	 */
	// Qwik City types `env.ASSETS` with the DOM's `Response` rather than the Workers one
	fetch: assetFetch as unknown as ExportedHandlerFetchHandler<EnvVars>,
} satisfies ExportedHandler<EnvVars>;
