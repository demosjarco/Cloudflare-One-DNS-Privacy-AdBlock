/**
 * Takes the place of Auth.js's built-in pages, and the Preact that renders them (see `standIns` in `vite.config.ts`).
 * `pages` in `~/routes/plugin@auth.ts` sends every one of them to this app's own instead. The only one Auth.js still renders itself is the error page, when the app's own would redirect to itself forever
 */
export default function page() {
	return { status: 500, html: 'There is a problem with the server configuration.' };
}

export const renderToString = (page: string | { html: string }) => (typeof page === 'string' ? page : page.html);
