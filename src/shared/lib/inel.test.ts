import { expect, it } from 'vitest';
import { oraDinPunct, peCadran, punct } from './inel';

it('așază orele pe cadran, cu miezul nopții sus', () => {
  expect(punct(100, 3)).toEqual([70.7, -70.7]);
  expect(peCadran([0, -210])).toEqual({ left: '50%', top: '0%' });
});

it('citește ora de sub deget, în afara mijlocului', () => {
  expect([oraDinPunct(0, -100, 200), oraDinPunct(100, 0, 200), oraDinPunct(-100, 0, 200), oraDinPunct(10, 10, 200)]).toEqual([0, 6, 18, null]);
});
