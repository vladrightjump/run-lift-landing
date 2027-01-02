import { act } from '@testing-library/react';

/** Așteaptă să se încheie cererile date ale paginii și ca ce-au adus să ajungă pe ecran. */
export const incheiate = (...cereri: Promise<unknown>[]) => act(async () => {
  await Promise.allSettled(cereri);
  // Continuările paginii sunt microtask-uri: la următorul task au rulat toate.
  await new Promise((r) => setTimeout(r, 0));
});
