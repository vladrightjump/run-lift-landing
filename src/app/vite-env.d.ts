/// <reference types="vite/client" />

/**
 * `VERCEL_ENV` ștampilat la build ('production' | 'preview' | 'development').
 * Injectat prin `define` în `vite.config.ts`; consumat de `shared/lib/canonicalHost.ts`.
 */
declare const BUILD_VERCEL_ENV: string;
