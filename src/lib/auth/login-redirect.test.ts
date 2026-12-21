import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginRedirectPath } from './login-redirect.ts';

test('unauthenticated redirect avoids the Auth.js /auth/* routes', () => {
	const target = loginRedirectPath('/abc123/lists');
	assert.ok(!target.startsWith('/auth/'));
	assert.equal(target, '/login?callbackUrl=%2Fabc123%2Flists');
});
