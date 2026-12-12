import { createElement } from 'react';
import { memberAccountsEnabled } from '../../shared/lib/memberAccess';
import { lazyRouteComponent, Navigate } from '@tanstack/react-router';

export const rutaCont = {
  path: '/cont',
  component: memberAccountsEnabled
    ? lazyRouteComponent(() => import('./ContPage'), 'ContPage')
    : () => createElement(Navigate, { to: '/', replace: true }),
} as const;
