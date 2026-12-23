import { routeLoader$, type RequestHandler } from '@builder.io/qwik-city';

export const onRequest: RequestHandler = ({ platform, sharedMap }) => {
	const isLocal = !('GIT_HASH' in platform.env);
	sharedMap.set('isLocal', isLocal);
};

export const useLocale = routeLoader$(({ locale }) => locale());
