import { Auth, skipCSRFCheck, type AuthConfig } from '@auth/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ignoreCallbackUrlCookie, invalidCallbackUrlCookie } from './callback-url-cookie';

const origin = 'https://app.example';

function session(cookie: string) {
	const config: AuthConfig = {
		basePath: '/auth',
		providers: [],
		secret: 'test-secret-that-is-long-enough-for-auth',
		trustHost: true,
		skipCSRFCheck,
		logger: { error: () => undefined, warn: () => undefined },
		cookies: invalidCallbackUrlCookie(cookie, origin) ? ignoreCallbackUrlCookie : undefined,
	};
	return Auth(new Request(`${origin}/auth/session`, { headers: { cookie } }), config);
}

void test('a quoted callback URL cookie no longer breaks the session lookup', async () => {
	for (const value of [`"${origin}"`, encodeURIComponent(`"${origin}"`)]) {
		const cookie = `__Secure-authjs.callback-url=${value}`;
		assert.equal(invalidCallbackUrlCookie(cookie, origin), '__Secure-authjs.callback-url');
		assert.equal((await session(cookie)).status, 200);
	}
});

void test('valid and absent callback URL cookies are left alone', () => {
	for (const value of [origin, encodeURIComponent(`${origin}/`), '/lists']) {
		assert.equal(invalidCallbackUrlCookie(`a=b; __Secure-authjs.callback-url=${value}`, origin), undefined);
	}
	assert.equal(invalidCallbackUrlCookie(null, origin), undefined);
});
