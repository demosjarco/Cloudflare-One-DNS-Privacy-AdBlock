import type { RequestHandler } from '@builder.io/qwik-city';
import { ServerTiming } from '~/lib/server-timing';

/** Plugins run in the order of their file names, and `00` puts this before `plugin@auth.ts` so the total includes it */
export const onRequest: RequestHandler = (event) => ServerTiming.attach(event);
