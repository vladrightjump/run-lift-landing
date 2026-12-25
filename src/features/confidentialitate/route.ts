import { lazyRouteComponent } from '@tanstack/react-router';

/** Politica de confidențialitate. Nu ține de nicio ediție și nu cere nimic de la server. */
export const rutaConfidentialitate = {
  path: '/confidentialitate',
  component: lazyRouteComponent(() => import('./pages/ConfidentialitatePage'), 'ConfidentialitatePage'),
} as const;
