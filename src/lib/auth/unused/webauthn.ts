import { MissingAdapter } from '@auth/core/errors';

/** Takes the place of Auth.js's passkey support, which needs a database adapter this app doesn't have (see `standIns` in `vite.config.ts`) */
export function assertInternalOptionsWebAuthn(): never {
	throw new MissingAdapter('Passkeys are left out of this build, see `standIns` in `vite.config.ts`');
}

export { assertInternalOptionsWebAuthn as getAuthenticationResponse, assertInternalOptionsWebAuthn as getRegistrationResponse, assertInternalOptionsWebAuthn as inferWebAuthnOptions, assertInternalOptionsWebAuthn as verifyAuthenticate, assertInternalOptionsWebAuthn as verifyRegister };
