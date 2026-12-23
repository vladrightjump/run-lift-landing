import { expect, it } from 'vitest';
import { obiective } from './obiective';

it('fiecare rând scris e un obiectiv, iar rândurile goale nu contează', () => {
  expect(obiective('Primii 5 km\r\n\n  10 tracțiuni \n')).toEqual(['Primii 5 km', '10 tracțiuni']);
  expect(obiective('')).toEqual([]);
  expect(obiective(undefined)).toEqual([]);
});
