import * as zm from 'zod/mini';

/**
 * Takes the place of the Zod 3 that qwik-city bundles (see `currentZod` in `vite.config.ts`).
 * This app's own forms use `zodMini$` (`./zod-mini.ts`), so all that still needs it is `@auth/qwik`, for its sign-in and sign-out forms. This is that much of Zod 3's chained API, validating with `zod/mini`: anything more passed to qwik-city's `zod$` fails
 */
export class Schema<Inner extends zm.ZodMiniType = zm.ZodMiniType> {
	constructor(readonly inner: Inner) {}

	optional() {
		return new Schema(zm.optional(this.inner));
	}

	async safeParseAsync(data: unknown) {
		const result = await zm.safeParseAsync(this.inner, data);
		return result.success ? result : { success: false, error: { issues: result.error.issues, flatten: () => zm.flattenError(result.error) } };
	}
}

type Shape = Record<string, Schema>;

class ObjectSchema extends Schema<zm.ZodMiniObject> {
	passthrough() {
		return new ObjectSchema(zm.catchall(this.inner, zm.unknown()));
	}

	partial() {
		return new ObjectSchema(zm.partial(this.inner));
	}
}

export const string = () => new Schema(zm.string());
export const custom = () => new Schema(zm.any());
export const object = (shape: Shape) => new ObjectSchema(zm.object(Object.fromEntries(Object.entries(shape).map(([key, { inner }]) => [key, inner]))));
export const record = (value: Schema) => new Schema(zm.record(zm.string(), value.inner));
export const union = (options: Schema[]) => new Schema(zm.union(options.map(({ inner }) => inner)));

export * as z from './qwik-city-zod';
