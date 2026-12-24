import type { RequestEvent, RequestEventBase, RequestHandler } from '@builder.io/qwik-city';

type SharedMap = RequestEventBase['sharedMap'];
/** A request event (`this` in a `server$`), or only its `sharedMap` where that's all there is */
export type TimingSource = SharedMap | Pick<RequestEventBase, 'sharedMap'>;

/** The name, with the description's parameter when there is one, and the milliseconds it took. Qwik City's own format */
type Metric = [name: string, duration?: number];

interface Timer {
	name: string;
	description?: string;
	start: number;
}

/** Calls reported as one metric, and how long at least one of them was running */
interface Merged {
	name: string;
	running: number;
	since: number;
	duration: number;
}

/**
 * Collects a request's `Server-Timing` metrics, like `hono/timing` does. `onRequest` below attaches it to every request.
 * `sharedMap` is a plain `Map` that Qwik City makes for each request, not async local storage, so it (or its event) has to be handed to every call.
 *
 * Only what finishes before the headers are sent can be reported: loaders, actions and `server$` functions, but not the page's render nor a deferred loader, which run while the body streams. Later calls do nothing.
 * On Workers the clock only moves on I/O, so only time work that does some: anything purely CPU shows up as 0.
 * @link https://hono.dev/docs/middleware/builtin/timing
 * @link https://developers.cloudflare.com/workers/runtime-apis/performance/
 */
export class ServerTiming {
	private static readonly KEY = 'serverTiming';
	/** Where Qwik City's dev server keeps its own measurements. In dev it writes a page's header from here itself, without `getWritableStream()`, so sharing its list is what gets these metrics (though not the total) on there */
	private static readonly QWIK_KEY = '@serverTiming';
	private static readonly TOTAL = 'total';

	private readonly timers = new Map<string, Timer>();
	private readonly metrics: Metric[] = [];
	private readonly merged = new Map<string, Merged>();
	private sent = false;

	private constructor(private readonly sharedMap: SharedMap) {
		sharedMap.set(ServerTiming.KEY, this);
		sharedMap.set(ServerTiming.QWIK_KEY, this.metrics);
	}

	// Request lifecycle

	/** Starts the total, and adds the header once the response's headers are about to be sent */
	public static attach(event: RequestEvent) {
		// A rewrite runs the plugins again for the same request
		if (event.sharedMap.has(ServerTiming.KEY)) return;

		const timing = new ServerTiming(event.sharedMap);
		ServerTiming.start(event, ServerTiming.TOTAL, 'Until headers sent');

		// Hono adds the header after `next()`, but by then Qwik City has sent them. Everything it sends (pages, JSON, redirects, errors) goes through this function, and the first call is what sends the headers
		const getWritableStream = event.getWritableStream;
		Object.assign(event, {
			getWritableStream: () => {
				timing.send(event.headers);
				return getWritableStream();
			},
		});
	}

	private send(headers: Headers) {
		if (this.sent) return;

		const now = performance.now();
		for (const { name, running, since, duration } of this.merged.values()) ServerTiming.set(this.sharedMap, name, running > 0 ? duration + (now - since) : duration);
		// After the merged ones, so that the total stays last
		for (const { name } of [...this.timers.values()]) ServerTiming.stop(this.sharedMap, name);

		// The dev server would replace this header with its own version of the same list
		this.sharedMap.delete(ServerTiming.QWIK_KEY);
		this.sent = true;
		headers.append('Server-Timing', this.metrics.map(([name, duration]) => (duration === undefined ? name : `${name};dur=${duration.toFixed(1)}`)).join(', '));
	}

	// Metrics

	/** Adds a metric that was measured elsewhere, or one without a duration */
	public static set(source: TimingSource, name: string, duration: number, description?: string): void;
	public static set(source: TimingSource, name: string, description?: string): void;
	public static set(source: TimingSource, name: string, durationOrDescription?: number | string, description?: string) {
		const timing = ServerTiming.from(source);
		if (!timing || timing.sent) return;

		const duration = typeof durationOrDescription === 'number' ? durationOrDescription : undefined;
		const label = typeof durationOrDescription === 'string' ? durationOrDescription : description;
		timing.metrics.push([label ? `${ServerTiming.token(name)};desc=${ServerTiming.quote(label)}` : ServerTiming.token(name), duration]);
	}

	// Timers

	/** Names are matched regardless of case. A timer still running when the headers are sent is stopped there */
	public static start(source: TimingSource, name: string, description?: string) {
		const timing = ServerTiming.from(source);
		if (!timing || timing.sent) return;

		timing.timers.set(name.toLowerCase(), { name, description, start: performance.now() });
	}

	public static stop(source: TimingSource, name: string) {
		const timing = ServerTiming.from(source);
		if (!timing || timing.sent) return;

		const timer = timing.timers.get(name.toLowerCase());
		if (!timer) {
			console.warn(`Server-Timing: "${name}" was stopped without being started`);
			return;
		}
		timing.timers.delete(name.toLowerCase());
		ServerTiming.set(source, timer.name, performance.now() - timer.start, timer.description);
	}

	/** Times `work`, also when it throws. Several can run at once under the same name, and one that outlives the headers is left out */
	public static async wrap<T>(source: TimingSource, name: string, work: () => T | Promise<T>, description?: string): Promise<T> {
		const start = performance.now();
		try {
			return await work();
		} finally {
			ServerTiming.set(source, name, performance.now() - start, description);
		}
	}

	/** Like `wrap`, but every call under this name adds up to a single metric. Time where several overlap is counted once, and calls still running when the headers are sent count up to then */
	public static async wrapMerged<T>(source: TimingSource, name: string, work: () => T | Promise<T>): Promise<T> {
		const timing = ServerTiming.from(source);
		if (!timing) return work();

		const key = name.toLowerCase();
		const merged = timing.merged.get(key) ?? { name, running: 0, since: 0, duration: 0 };
		timing.merged.set(key, merged);

		if (merged.running++ === 0) merged.since = performance.now();
		try {
			return await work();
		} finally {
			if (--merged.running === 0) merged.duration += performance.now() - merged.since;
		}
	}

	// Helpers

	private static from(source: TimingSource) {
		return (source instanceof Map ? source : source.sharedMap).get(ServerTiming.KEY) as ServerTiming | undefined;
	}

	/** `Headers` throws on some characters, and a bad metric name shouldn't fail the request */
	private static token(name: string) {
		return name.replace(/[^\w!#$%&'*+.^`|~-]/g, '_') || '_';
	}

	private static quote(description: string) {
		return `"${description.replace(/[^\x20-\x7e]/g, '?').replace(/["\\]/g, '\\$&')}"`;
	}
}

/** Plugins run in the order of their file names, and `00` puts this before `plugin@auth.ts`, whose calls to Cloudflare are timed */
export const onRequest: RequestHandler = (event) => ServerTiming.attach(event);
