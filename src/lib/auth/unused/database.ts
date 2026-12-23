import { MissingAdapter } from '@auth/core/errors';

/**
 * Takes the place of what Auth.js only does with a database adapter: linking accounts and creating users, and signing in by email (see `standIns` in `vite.config.ts`).
 * This app keeps its session in the cookie and has no adapter
 */
export async function handleLoginOrRegister<User, Account extends { type?: string; providerAccountId?: string }>(_sessionToken: unknown, user: User, account: Account | undefined, options: { adapter?: unknown }) {
	if (options.adapter) throw new MissingAdapter('Database adapters are left out of this build, see `standIns` in `vite.config.ts`');
	if (!account?.providerAccountId || !account.type) throw new Error('Missing or invalid provider account');
	return { user, account };
}

export async function sendToken(): Promise<never> {
	throw new MissingAdapter('Email sign-in is left out of this build, see `standIns` in `vite.config.ts`');
}
