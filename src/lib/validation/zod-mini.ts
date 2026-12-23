import { implicit$FirstArg, type QRL } from '@builder.io/qwik';
import type { RequestEvent, z, zod$ } from '@builder.io/qwik-city';
import { isServer } from '@builder.io/qwik/build';
import * as zm from 'zod/mini';

/** The `zm` that a `zodMini$` callback gets. Handing over the whole `zod/mini` namespace would put all of it in the Worker (+332 KB), so add what a schema needs here */
const builders = {
	_default: zm._default,
	array: zm.array,
	coerce: zm.coerce,
	enum: zm.enum,
	gte: zm.gte,
	guid: zm.guid,
	int: zm.int,
	lte: zm.lte,
	minLength: zm.minLength,
	object: zm.object,
	optional: zm.optional,
	pipe: zm.pipe,
	refine: zm.refine,
	string: zm.string,
	url: zm.url,
};

/** What `zod$` returns for a schema with the same input and output. It's what gives an action's `data` its type. (`ZodRawShape` is only there because `zod$`'s other overloads ask for it) */
type FormValidator<Schema extends zm.ZodMiniType> = ReturnType<typeof zod$<z.ZodType<zm.output<Schema>, z.ZodTypeDef, zm.input<Schema>> & z.ZodRawShape>>;

/** Same overloads as `zod$` */
interface ZodMiniConstructor {
	<Shape extends zm.core.$ZodShape>(schema: Shape): FormValidator<zm.ZodMiniObject<Shape>>;
	<Shape extends zm.core.$ZodShape>(schema: (zod: typeof builders, event: RequestEvent) => Shape): FormValidator<zm.ZodMiniObject<Shape>>;
	<Schema extends zm.ZodMiniType>(schema: Schema): FormValidator<Schema>;
	<Schema extends zm.ZodMiniType>(schema: (zod: typeof builders, event: RequestEvent) => Schema): FormValidator<Schema>;
}

/** The rejected fields and why, in the shape `zod$` fails with: one message for a plain field, and all of them under `name[]` for an array or its entries */
function toFailure(issues: readonly zm.core.$ZodIssue[]) {
	const formErrors: string[] = [];
	const fieldErrors: Record<string, string | string[]> = {};
	for (const { path, message, ...issue } of issues) {
		const parts = 'expected' in issue && issue.expected === 'array' ? [...path, 0] : path;
		const field = parts.reduce<string>((name, part) => (typeof part === 'number' ? `${name}[]` : name ? `${name}.${String(part)}` : String(part)), '');
		if (!field) formErrors.push(message);
		else if (field.includes('[]')) fieldErrors[field] = [...(fieldErrors[field] ?? []), message];
		else fieldErrors[field] = message;
	}
	return { formErrors, fieldErrors };
}

type SchemaOrShape = zm.ZodMiniType | zm.core.$ZodShape;

export function zodMiniQrl(schema: QRL<SchemaOrShape | ((zod: typeof builders, event: RequestEvent) => SchemaOrShape)>) {
	// Same as qwik-city's validators: nothing to run in the browser
	if (!isServer) return undefined;

	return {
		async validate(event: RequestEvent, data: unknown) {
			const resolved = await schema.resolve();
			const built = typeof resolved === 'function' ? resolved(builders, event) : resolved;
			const result = await zm.safeParseAsync(built instanceof zm.ZodMiniType ? built : zm.object(built), data ?? (await event.parseBody()));
			return result.success ? { success: true, data: result.data } : { success: false, status: 400, error: toFailure(result.error.issues) };
		},
	};
}

/** qwik-city's `zod$`, with this app's `zod/mini` in place of the Zod 3 that qwik-city bundles */
export const zodMini$ = /* @__PURE__ */ implicit$FirstArg(zodMiniQrl) as unknown as ZodMiniConstructor;
