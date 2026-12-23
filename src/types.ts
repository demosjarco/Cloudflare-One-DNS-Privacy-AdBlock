export interface EnvVars extends Omit<Cloudflare.Env, ''>, TypedBindings {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface TypedBindings {}
