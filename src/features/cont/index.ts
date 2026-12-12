import { createElement } from 'react';
import { profilesEnabled } from '../../shared/lib/memberAccess';
import { lazyRouteComponent, Navigate } from '@tanstack/react-router';

export const rutaCont = {
  path: '/cont',
  component: profilesEnabled
    ? lazyRouteComponent(() => import('./ContPage'), 'ContPage')
    : () => createElement(Navigate, { to: '/', replace: true }),
} as const;
