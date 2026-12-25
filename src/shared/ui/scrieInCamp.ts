/** Pune o valoare într-un câmp ca și cum ar fi scris-o omul: React și formularele o primesc prin `onChange`. */
export const scrieInCamp = (camp: HTMLInputElement, valoare: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(camp, valoare);
  camp.dispatchEvent(new Event('input', { bubbles: true }));
};
