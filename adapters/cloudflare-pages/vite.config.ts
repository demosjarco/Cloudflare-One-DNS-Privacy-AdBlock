import { cloudflarePagesAdapter } from '@builder.io/qwik-city/adapters/cloudflare-pages/vite';
import { extendConfig } from '@builder.io/qwik-city/vite';
import baseConfig, { runtimeModules } from '../../vite.config';

/**
 * The Worker's build. What only makes sense on the server is set here and not in the base config, which also builds what the browser gets:
 * there, a `node:` or `cloudflare:` import has nothing to resolve to, so server code that leaks into a page fails that build instead of being quietly waved through
 */
export default extendConfig(baseConfig, () => {
	return {
		build: {
			ssr: true,
			ssrManifest: true,
			rollupOptions: {
				// `entry.cloudflare-workers` is what wrangler uploads as the Worker (`main` in `wrangler.json`); `entry.cloudflare-pages` is what the adapter looks for
				input: ['src/entry.cloudflare-workers.ts', 'src/entry.cloudflare-pages.tsx', '@qwik-city-plan'],
				// Everything the runtime provides stays an import in the bundle
				external: runtimeModules,
			},
		},
		ssr: {
			// Wrangler uploads this output as-is (`no_bundle`), so every dependency has to be inlined here. The adapter already sets this, but the deploy depends on it
			noExternal: true,
		},
		plugins: [cloudflarePagesAdapter()],
	};
});
