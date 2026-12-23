import { expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { SNAPSHOT_CONFIG } from '../../../../../../shared/content/eventConfig';
import { DEFAULT_TEXTS } from '../../../../../../shared/content/eventTexts';
import { baraActiuni, camp, deschideCiorna, deschideDialogEditieNoua, eroareaCampului, listEventConfig, rand, saveEventConfigDraft } from '../test-support';

const scrie = (eticheta: string, value: string) => fireEvent.change(camp(eticheta), { target: { value } });
const salveaza = () => fireEvent.click(within(baraActiuni()).getByRole('button', { name: 'Salvează' }));

it('o ediție publicată fără texte arată în formular textele de azi', async () => {
  const { texts: _, ...vechi } = SNAPSHOT_CONFIG;
  listEventConfig.mockResolvedValue([rand({ config: vechi as typeof SNAPSHOT_CONFIG })]);
  await deschideCiorna();
  expect(camp('Titlul mare').value).toBe(DEFAULT_TEXTS.heroTitle);
  expect(camp('Etapa 2: detaliile').value.split('\n')).toEqual(DEFAULT_TEXTS.steps[1].details);
});

it('textele schimbate se salvează în ciornă, cu listele rând cu rând', async () => {
  await deschideCiorna();
  scrie('Titlul mare', 'Alergare de iarnă');
  scrie('Etapa 3: numele', 'FINISH');
  scrie('Pe scurt', 'Primul\nAl doilea');
  salveaza();
  await waitFor(() => expect(saveEventConfigDraft).toHaveBeenCalled());
  expect(saveEventConfigDraft.mock.calls[0][2].texts).toEqual({
    ...DEFAULT_TEXTS,
    heroTitle: 'Alergare de iarnă',
    summary: ['Primul', 'Al doilea'],
    steps: [DEFAULT_TEXTS.steps[0], DEFAULT_TEXTS.steps[1], { ...DEFAULT_TEXTS.steps[2], name: 'FINISH' }],
  });
});

it.each([
  ['Titlul mare', ' ', /nu poate fi gol/],
  ['Titlul mare', 'x'.repeat(41), /cel mult 40/],
  ['Textul de sub titlu', '', /nu poate fi gol/],
  ['Introducerea formatului', '', /nu poate fi goală/],
  ['Etapa 1: numele', '', /nevoie de un nume/],
  ['Etapa 1: fraza de început', '', /frază de început/],
  ['Etapa 1: detaliile', '\n', /cel puțin un detaliu/],
  ['Pe scurt', '', /cel puțin un rând/],
])('„%s” completat cu „%s” oprește publicarea', async (eticheta, valoare, mesaj) => {
  await deschideCiorna();
  scrie(eticheta, valoare);
  expect(eroareaCampului(eticheta)).toMatch(mesaj);
  expect((within(baraActiuni()).getByRole('button', { name: /publică/i }) as HTMLButtonElement).disabled).toBe(true);
});

it('dialogul de ediție nouă spune că textele sunt copiate și cere să fie verificate', async () => {
  await deschideDialogEditieNoua();
  fireEvent.change(screen.getByLabelText('Data cursei'), { target: { value: '2027-05-15' } });
  expect(await screen.findByText(new RegExp(`copiate din ediția ${SNAPSHOT_CONFIG.number}, verifică-le`))).toBeDefined();
});
