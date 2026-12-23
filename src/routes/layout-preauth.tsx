import { routeLoader$ } from '@builder.io/qwik-city';

export const useLocale = routeLoader$(({ locale }) => locale());
