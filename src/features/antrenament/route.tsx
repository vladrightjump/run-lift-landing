import { memberAccountsEnabled } from '../../shared/lib/memberAccess';
import { lazyRouteComponent } from '@tanstack/react-router';

/**
 * Ruta `/antrenament`. Pagina se încarcă la cerere: importul dinamic e singura
 * legătură cu ea, deci cine folosește doar cardurile nu descarcă pagina.
 */
export const rutaAntrenament = {
  path: '/antrenament',
  component: lazyRouteComponent(() => import('./pages/AntrenamentPage'), 'AntrenamentPage'),
} as const;

export const rutaAntrenamenteOnline = {
  path: '/antrenamente-online',
  component: memberAccountsEnabled
    ? lazyRouteComponent(() => import('./pages/AntrenamenteOnlinePage'), 'AntrenamenteOnlinePage')
    : lazyRouteComponent(() => import('./pages/PublicProgramPage'), 'PublicProgramPage'),
} as const;
