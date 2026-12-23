import type { Cookie } from '@builder.io/qwik-city';
import * as zm from 'zod/mini';

/** SSR-only (httpOnly) cache of which of the signed-in user's Cloudflare accounts this session's OAuth token can actually reach. See the account-picker discussion this was built from: `memberships.read` lists every account the human belongs to, but the Zero Trust scope granted at consent only authorizes the one account picked in that flow - there's no claim identifying which one, so the only way to find out is to probe. */
export const VERIFIED_ACCOUNTS_COOKIE = 'zt_verified_accounts';

/**
 * How long a membership change (added to or removed from an account) can take to show. Every page load after this runs out waits for the probes again, which about doubles it.
 * Staleness only affects which accounts are listed: Cloudflare still checks the token on every call, and signing in again starts over (see `sub` below).
 */
export const VERIFIED_ACCOUNTS_TTL_SECONDS = 60 * 60;

export interface VerifiedAccount {
	id: string;
	name: string;
}

const verifiedAccountSchema = zm.lazy(() =>
	zm.object({
		id: zm.string(),
		name: zm.string(),
	}),
);

const verifiedAccountsPayloadSchema = zm.lazy(() =>
	zm.object({
		// The JWT `sub` (a per-sign-in random UUID from auth.js, not the Cloudflare user id) this cache was built for. A mismatch - re-login, a different user on a shared browser - invalidates the cookie immediately instead of leaking the previous session's accounts for the rest of the TTL.
		sub: zm.string(),
		accounts: zm.array(verifiedAccountSchema),
	}),
);

/** Returns `undefined` on a missing, malformed, tampered, or session-mismatched cookie - any of those must fall back to re-probing, never to trusting stale/foreign data. */
export function readVerifiedAccounts(cookie: Cookie, sub: string): VerifiedAccount[] | undefined {
	let payload: unknown;
	try {
		payload = cookie.get(VERIFIED_ACCOUNTS_COOKIE)?.json();
	} catch {
		return undefined;
	}
	if (payload === undefined) return undefined;

	const result = zm.safeParse(verifiedAccountsPayloadSchema, payload);
	if (!result.success || result.data.sub !== sub) return undefined;

	return result.data.accounts;
}

export function writeVerifiedAccounts(cookie: Cookie, sub: string, accounts: VerifiedAccount[], secure: boolean): void {
	cookie.set(
		VERIFIED_ACCOUNTS_COOKIE,
		{ sub, accounts },
		{
			httpOnly: true,
			secure,
			sameSite: 'lax',
			path: '/',
			maxAge: VERIFIED_ACCOUNTS_TTL_SECONDS,
		},
	);
}
