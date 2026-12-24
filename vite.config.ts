import { qwikCity } from '@builder.io/qwik-city/vite';
import { qwikVite } from '@builder.io/qwik/optimizer';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { fileURLToPath } from 'node:url';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type Plugin } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

/** Everything the Workers runtime provides. The Worker's build leaves these as imports */
export const runtimeModules = [/^node:/, /^cloudflare:/];

/**
 * What must never reach the browser: the auth secrets' handling and tokens, the Worker's entries and config, the packages only they use, and anything Node or the Workers runtime provides.
 * Qwik drops a `routeLoader$`, `routeAction$` or `server$` body from the browser's build, and the imports only that body used go with it. Use one of these from a component or an event handler (or from a `$` function Qwik doesn't know is server-only, like `QwikAuth$`) and it stays
 */
const serverOnly = [/^src\/(lib\/auth\/|lib\/tracing\.ts|routes\/plugin@00-server-timing\.ts|entry\.(cloudflare|ssr|preview))/i, /^wrangler\.json/i, /node_modules\/(cloudflare|@auth\/core|@panva\/hkdf|jose|oauth4webapi|preact|preact-render-to-string|wrangler)\//i, /^(node|cloudflare):/i, /__vite-browser-external/i];
/** What must never reach the Worker: what only runs in a page or a service worker, what only builds the app, and a Node module swapped for the browser's empty stub */
const browserOnly = [/^src\/routes\/service-worker\.ts/i, /node_modules\/(flowbite|@popperjs|vite|wrangler|miniflare)\//i, /__vite-browser-external/i];
/** The repository's folder, which the paths above start from */
const repository = fileURLToPath(new URL('./', import.meta.url)).replaceAll('\\', '/');

/** Fails a build holding what belongs to the other side, naming the file and the chunk. The Worker's build also fails on an import nothing will provide, as it's uploaded without another bundling pass */
function keepSidesApart(): Plugin {
	let side: 'browser' | 'Worker' | undefined;
	return {
		name: 'keep-sides-apart',
		apply: 'build',
		configResolved({ build, ssr }) {
			// The preview server's build is neither: it runs in Node and leaves its dependencies as imports
			side = !build.ssr ? 'browser' : ssr.noExternal === true ? 'Worker' : undefined;
		},
		generateBundle(_options, bundle) {
			if (!side) return;
			const forbidden = side === 'browser' ? serverOnly : browserOnly;
			const leaks = Object.values(bundle).flatMap((chunk) => {
				if (chunk.type !== 'chunk') return [];
				const bundled = Object.entries(chunk.modules)
					.filter(([, { renderedLength }]) => renderedLength > 0)
					.map(([id]) => id.replaceAll('\\', '/').replace(repository, ''));
				const imports = [...chunk.imports, ...chunk.dynamicImports];
				// Relative ones are files of the build itself, some of which are only written after it
				const unprovided = side === 'Worker' ? imports.filter((id) => !(id in bundle) && !id.startsWith('./') && !runtimeModules.some((pattern) => pattern.test(id))) : [];
				return [...[...bundled, ...imports].filter((id) => forbidden.some((pattern) => pattern.test(id))), ...unprovided].map((id) => `${id} (in ${chunk.fileName})`);
			});
			if (leaks.length) this.error(`Code that doesn't belong in the ${side}'s build:\n${leaks.join('\n')}`);
		},
	};
}

/**
 * Parts of packages that this app can't do without but tree-shaking can't drop, each with the small file that takes its place in the build. `file` starts from `src/lib`
 */
const standIns = [
	// `@auth/qwik` validates with qwik-city's `zod$`, which runs on the Zod 3 that qwik-city bundles. This one runs on the app's `zod/mini`
	{ importer: /\/@builder\.io\/qwik-city\//i, id: /^zod$/i, file: 'validation/qwik-city-zod.ts' },
	// Auth.js picks what to do from the config at run time, so it brings along every way to sign in and a page for each
	{ importer: /\/@auth\/core\/lib\/pages\/index\.js$/i, id: /^(preact-render-to-string|\.\/(error|signin|signout|verify-request)\.js)$/i, file: 'auth/unused/pages.ts' },
	{ importer: /\/@auth\/core\/lib\/pages\/index\.js$/i, id: /^\.\/styles\.js$/i, file: 'auth/unused/styles.ts' },
	{ importer: /\/@auth\/core\/lib\/actions\//i, id: /\/(handle-login|send-token)\.js$/i, file: 'auth/unused/database.ts' },
	{ importer: /\/@auth\/core\/lib\/actions\//i, id: /\/webauthn-utils\.js$/i, file: 'auth/unused/webauthn.ts' },
];

/** Puts `standIns` in place, and fails the Worker's build if one no longer matches anything, as after an update that moved what it replaces */
function replaceWithStandIns(): Plugin {
	const unused = new Set(standIns);
	let worker = false;
	return {
		name: 'stand-ins',
		enforce: 'pre',
		configResolved({ build, command, ssr }) {
			worker = command === 'build' && !!build.ssr && ssr.noExternal === true;
		},
		resolveId(id, importer) {
			const from = importer?.replaceAll('\\', '/');
			const standIn = from && standIns.find((candidate) => candidate.id.test(id) && candidate.importer.test(from));
			if (!standIn) return;
			unused.delete(standIn);
			return fileURLToPath(new URL(`./src/lib/${standIn.file}`, import.meta.url));
		},
		buildEnd(error) {
			if (!error && worker && unused.size) this.error(`Nothing left to replace with:\n${[...unused].map(({ file }) => `src/lib/${file}`).join('\n')}`);
		},
	};
}

/** `tmp/stats.client.html` and `tmp/stats.server.html`: a report for each build, so the Worker's doesn't replace the browser's */
function bundleStats(): Plugin {
	let report: Plugin | undefined;
	return {
		name: 'bundle-stats',
		apply: 'build',
		configResolved({ build }) {
			report = visualizer({
				filename: `tmp/stats.${build.ssr ? 'server' : 'client'}.html`,
				template: 'sunburst',
				// To match wrangler uploaded format
				gzipSize: true,
			}) as Plugin;
		},
		async generateBundle(...hookArguments) {
			const write = report?.generateBundle;
			await (typeof write === 'function' ? write : write?.handler)?.apply(this, hookArguments);
		},
	};
}

/**
 * Note that Vite normally starts from `index.html` but the qwikCity plugin makes start at `src/entry.ssr.tsx` instead.
 */
export default defineConfig(async ({ command }) => {
	return {
		plugins: [
			replaceWithStandIns(),
			tailwindcss(),
			qwikCity({ platform: command === 'serve' ? await import('wrangler').then(({ getPlatformProxy }) => getPlatformProxy()) : {} }),
			qwikVite(),
			tsconfigPaths({ root: '.' }),
			nodeResolve({
				browser: true,
				modulesOnly: true,
				preferBuiltins: true,
			}),
			...(command === 'serve'
				? [
						basicSsl({
							/** name of certification */
							name: 'CFODPA Local',
							/** custom trust domains */
							domains: ['localhost'],
							/** custom certification directory */
							certDir: 'tmp',
						}),
					]
				: []),
			paraglideVitePlugin({ project: './project.inlang', outdir: './src/paraglide', outputStructure: command === 'serve' ? 'locale-modules' : 'message-modules' }),
			keepSidesApart(),
			bundleStats(),
		],
		server: {
			headers: {
				// Don't cache the server response in dev mode
				'Cache-Control': 'public, max-age=0',
			},
		},
		preview: {
			headers: {
				// Do cache the server response in preview (non-adapter production build)
				'Cache-Control': 'public, max-age=600',
			},
		},
		build: {
			target: 'esnext',
			sourcemap: true,
			emptyOutDir: true,
			manifest: true,
		},
		// This tells Vite which dependencies to pre-build in dev mode.
		optimizeDeps: {
			include: [],
			// Put problematic deps that break bundling here, mostly those with binaries.
			// For example ['better-sqlite3'] if you use that in server functions.
			exclude: [],
		},
	};
});
