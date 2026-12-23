import * as zm from 'zod/mini';

export const THEME_COOKIE_NAME = 'theme-mode';

export const themePreferenceSchema = zm.lazy(() => zm.catch(zm.enum(['light', 'dark', 'system']), 'system'));
