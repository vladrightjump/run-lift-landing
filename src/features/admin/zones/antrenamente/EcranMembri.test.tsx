import { obiectiv, omCuObiective } from '../../../../../tests/support/builders/member';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { FurnizorSesiuneAdmin } from '../../data/adminSession';
import { EcranMembri } from './EcranMembri';
import type { SalaAntrenament } from './api';
import { comandaSala, dateSala, membruSala } from '../../../../../tests/support/builders/sala';
import { rpcHandler } from '../../../../../tests/support/handlers';
import { server } from '../../../../../tests/support/vitest.setup';

const api = vi.hoisted(() => ({
  incarcaSala: vi.fn(),
  verificaMembri: vi.fn(),
  scoateDinGrup: vi.fn(),
  leagaCont: vi.fn(),
  membruDinCont: vi.fn(),
  salveazaMembru: vi.fn(),
  incarcaAniversare: vi.fn(),
  incarcaSituatieAniversari: vi.fn(),
  salveazaAniversare: vi.fn(),
  unesteMembri: vi.fn(),
}));
vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  ...api,
}));
const incarcaProfilFeedback = vi.hoisted(() => vi.fn());
vi.mock('./feedbackApi', async (orig) => ({ ...(await orig<typeof import('./feedbackApi')>()), incarcaProfilFeedback }));

const randeaza = () =>
  render(
    <FurnizorSesiuneAdmin token="tok" onAuthError={() => false} showToast={vi.fn()}>
      <EcranMembri />
    </FurnizorSesiuneAdmin>
  );

const randul = (nume: string) => screen.getByText(nume, { selector: '[data-css~="admin-sala-nume"], [data-css~="admin-sala-nume"] *' }).closest('li') as HTMLElement;

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  Object.values(api).forEach((f) => f.mockResolvedValue(undefined));
  api.incarcaSituatieAniversari.mockResolvedValue([]);
  incarcaProfilFeedback.mockReset();
});
afterEach(cleanup);

describe('Activitatea din profilul unui membru', () => {
  const sesiune = (id: string, session_date: string, peste: Partial<SalaAntrenament> = {}): SalaAntrenament => ({
    id, session_date, starts_at: '06:30', location: 'Parc', status: 'done',
    poll_sent: true, poll_roster: ['ion'], ...peste,
  });

  const deschide = async () => {
    await screen.findByText('Ion');
    const buton = within(randul('Ion')).getByRole('button', { name: /Profil/ });
    buton.focus();
    fireEvent.click(buton);
    return { buton, dialog: within(screen.getByRole('dialog')) };
  };

  it('arată numele preferat, obiectivul și răspunsurile eligibile din ultimele 30 de zile', async () => {
    api.incarcaSala.mockResolvedValue(dateSala({
      antrenamente: [
        sesiune('azi', '2026-10-07', { poll_roster: [] }),
        sesiune('recent', '2026-10-05', { poll_roster: null }),
        sesiune('anulat', '2026-10-04', { status: 'cancelled' }),
        sesiune('manual', '2026-10-03', { poll_sent: false }),
        sesiune('neeligibil', '2026-10-02', { poll_roster: ['ana'] }),
        sesiune('fara-raspuns', '2026-10-01'),
        sesiune('limita', '2026-09-08'),
        sesiune('vechi', '2026-09-07'),
        sesiune('viitor', '2026-10-08'),
      ],
      raspunsuri: ([
        ['azi', 'yes', '2026-10-06T15:00:00Z'],
        ['recent', 'no', '2026-10-06T22:30:00Z'],
        ['manual', 'yes', '2026-10-07T08:00:00Z'],
      ] as const).map(([session_id, response, responded_at]) => ({
        session_id, response, responded_at, member_id: 'ion', is_first_training: false,
      })),
    }));
    incarcaProfilFeedback.mockResolvedValue({ display_name: 'Ionuț', training_goal: null });
    server.use(rpcHandler('admin_goals', () => HttpResponse.json([omCuObiective([obiectiv('g', 'Primii 5 km fără pauză')], { member_id: 'ion' })])));
    randeaza();
    const { buton, dialog } = await deschide();
    expect(await dialog.findByRole('heading', { name: 'Ionuț' })).toBeTruthy();
    expect(await dialog.findByText('Primii 5 km fără pauză')).toBeTruthy();
    const tabel = within(dialog.getByRole('table'));
    expect(tabel.getAllByRole('row')).toHaveLength(5);
    expect(tabel.getByRole('row', { name: /7 oct.*Vine/ })).toBeTruthy();
    expect(tabel.getByRole('row', { name: /5 oct.*Nu vine/ })).toBeTruthy();
    expect(tabel.getByRole('row', { name: /8 sep.*Fără răspuns/ })).toBeTruthy();
    expect(dialog.getByText('2 / 4')).toBeTruthy();
    expect(dialog.getByText(/7 oct.*01:30/)).toBeTruthy();
    expect(incarcaProfilFeedback).toHaveBeenCalledExactlyOnceWith('tok', 'ion', expect.any(AbortSignal));
    fireEvent.keyDown(dialog.getByRole('button', { name: 'Închide' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(buton);
  });

  it('arată realizările, pe aceleași zile ca în contul membrului', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-07T05:00:00+03:00') });
    const zile = ['01', '03', '08', '10', '15', '17', '22', '24', '29'].map((z) => `2026-09-${z}`);
    const antrenamente = [...zile.map((z) => sesiune(z, z)), sesiune('anulat', '2026-09-30', { status: 'cancelled' }), sesiune('azi', '2026-10-07')];
    api.incarcaSala.mockResolvedValue(dateSala({
      antrenamente: antrenamente.reverse(),
      raspunsuri: [...zile, 'azi'].map((session_id) => ({ session_id, member_id: 'ion', response: 'yes' as const, is_first_training: false, responded_at: '2026-09-01T08:00:00Z' })),
    }));
    incarcaProfilFeedback.mockResolvedValue({ display_name: 'Ion', training_goal: null });
    randeaza();
    const { dialog } = await deschide();
    await dialog.findByRole('list', { name: 'Obținute' });
    const lista = (name: string) => within(dialog.getByRole('list', { name })).getAllByRole('listitem').map((li) => li.querySelector('span')!.textContent);
    expect(lista('Obținute')).toEqual(['Toată luna septembrie1 oct 2026', '4 săptămâni la rând22 sept 2026', 'Primul antrenament1 sept 2026']);
    // Antrenamentul de azi, de la 06:30, încă n-a început.
    expect(lista('Urmează')[0]).toBe('10 antrenamente9 din 10');
    vi.useRealTimers();
  });

  it('păstrează răspunsurile disponibile când lipsește migrarea pentru profil', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    incarcaProfilFeedback.mockResolvedValue('migrare_lipsa');
    randeaza();
    const { dialog } = await deschide();
    expect(await dialog.findByText(/după aplicarea migrării pentru profiluri/)).toBeTruthy();
    expect(dialog.getByRole('row', { name: /6 oct.*Fără răspuns/ })).toBeTruthy();
  });
});

describe('Membrii grupului', () => {
  it('caută după utilizatorul de Telegram', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.change(screen.getByLabelText('Caută un membru'), { target: { value: '@ana_run' } });
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.queryByText('Ion')).toBeNull();
  });

  it('Covers AE2. la un admin, scoaterea e dezactivată și spune de ce', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    const rand = randul('Roma');
    const buton = within(rand).getByRole('button', { name: /Scoate din grup/ }) as HTMLButtonElement;
    expect(buton.disabled).toBe(true);
    expect(within(rand).getByText('Adminii grupului nu se scot.')).toBeTruthy();
  });

  it('fără cont de Telegram, scoaterea e dezactivată', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(screen.getByRole('button', { name: /^Neverificați/ }));
    expect((within(randul('Fara')).getByRole('button', { name: /Scoate din grup/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Covers AE3. o scoatere eșuată rămâne la vedere, cu motivul, și se poate reîncerca', async () => {
    // Cererea păstrează starea sportivă; eșecul rămâne vizibil și pentru activi.
    api.incarcaSala.mockResolvedValue(
      dateSala({
        membri: [...dateSala().membri.filter((m) => m.id !== 'ion'), membruSala('ion', { status: 'active', telegram_membership: 'unknown' })],
        scoateri: [
          comandaSala({ action: 'kick_member', member_id: 'ion', status: 'failed', result: 'Bad Request: not enough rights' }),
        ],
      })
    );
    randeaza();
    const sectiune = (await screen.findByRole('heading', { name: /Scoateri eșuate/ })).closest('section') as HTMLElement;
    expect(within(sectiune).getByText(/scoaterea a eșuat: Bad Request: not enough rights/)).toBeTruthy();
    fireEvent.click(within(sectiune).getByRole('button', { name: /Reîncearcă scoaterea lui Ion/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Scoate din grup' }));
    await waitFor(() => expect(api.scoateDinGrup).toHaveBeenCalledWith('tok', 'ion'));
  });

  it('un membru ieșit cu scoaterea reușită nu apare la „Scoateri eșuate" și nu se mai scoate', async () => {
    api.incarcaSala.mockResolvedValue(
      dateSala({
        membri: [...dateSala().membri.filter((m) => m.id !== 'ion'), membruSala('ion', { status: 'cancelled', telegram_membership: 'left' })],
        scoateri: [comandaSala({ action: 'kick_member', member_id: 'ion', status: 'done' })],
      })
    );
    randeaza();
    await screen.findByText('Ana');
    expect(screen.queryByRole('heading', { name: /Scoateri eșuate/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Arhivă/ }));
    expect((within(randul('Ion')).getByRole('button', { name: /Scoate din grup: E deja ieșit/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('o scoatere eșuată rămâne reîncercabilă și după 30 de comenzi mai noi', async () => {
    // `comenzi` are doar ultimele 30; scoaterea eșuată e mai veche decât toate,
    // deci o găsește doar `scoateri` (ultima scoatere a fiecărui membru).
    api.incarcaSala.mockResolvedValue(
      dateSala({
        membri: [...dateSala().membri.filter((m) => m.id !== 'ion'), membruSala('ion', { status: 'active', telegram_membership: 'unknown' })],
        comenzi: Array.from({ length: 30 }, (_, i) => comandaSala({ id: `c${i}`, action: 'send_summary', status: 'done' })),
        scoateri: [comandaSala({ action: 'kick_member', member_id: 'ion', status: 'failed', result: 'Bad Request: not enough rights' })],
      })
    );
    randeaza();
    const sectiune = (await screen.findByRole('heading', { name: /Scoateri eșuate/ })).closest('section') as HTMLElement;
    expect(within(sectiune).getByRole('button', { name: /Reîncearcă scoaterea lui Ion/ })).toBeTruthy();
  });

  it('un cont parcat al cărui id e deja al unui membru nu mai apare la „nelegate"', async () => {
    // Botul l-a legat după utilizator (sau id-ul a fost scris din „Editează"),
    // dar rândul parcat a rămas: n-ar avea niciun buton care să-l rezolve.
    api.incarcaSala.mockResolvedValue(
      dateSala({
        necunoscuti: [
          { telegram_user_id: 909, username: 'nou', first_name: 'Dan', last_name: null, created_at: 'x' },
          { telegram_user_id: 1005, username: 'maria_tg', first_name: 'Maria', last_name: null, created_at: 'x' },
        ],
      })
    );
    randeaza();
    const titlu = await screen.findByRole('heading', { name: /Conturi de Telegram nelegate/ });
    expect(within(titlu).getByText('1')).toBeTruthy();
    const sectiune = titlu.closest('section') as HTMLElement;
    expect(within(sectiune).queryByLabelText(/contul lui Maria/)).toBeNull();
    expect(within(sectiune).getByLabelText('Membrul de care se leagă contul lui Dan')).toBeTruthy();
  });

  it('arată ID-urile Telegram pentru conturile nelegate fără nume', async () => {
    api.incarcaSala.mockResolvedValue(dateSala({
      necunoscuti: [901, 902].map(telegram_user_id => ({
        telegram_user_id, username: null, first_name: null, last_name: null, created_at: 'x',
      })),
    }));
    randeaza();
    const id = await screen.findByText('ID Telegram 901');
    const alDoilea = screen.getByText('ID Telegram 902');
    expect(id.closest('li')).not.toBe(alDoilea.closest('li'));
    expect(within(id.closest('li')!).getByRole('combobox').getAttribute('aria-describedby')).toBe(id.id);
  });

  it('fără conturi cu adevărat nelegate, secțiunea lipsește', async () => {
    api.incarcaSala.mockResolvedValue(
      dateSala({
        necunoscuti: [{ telegram_user_id: 1005, username: 'maria_tg', first_name: 'Maria', last_name: null, created_at: 'x' }],
      })
    );
    randeaza();
    await screen.findByText('Ion');
    expect(screen.queryByRole('heading', { name: /Conturi de Telegram nelegate/ })).toBeNull();
  });

  it('scoaterea unui membru obișnuit cere confirmare, apoi cheamă serverul', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(within(randul('Ion')).getByRole('button', { name: /Scoate-l pe Ion/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Scoate din grup' }));
    await waitFor(() => expect(api.scoateDinGrup).toHaveBeenCalledWith('tok', 'ion'));
  });

  it('leagă un cont necunoscut de membrul ales', async () => {
    api.incarcaSala.mockResolvedValue(
      dateSala({
        necunoscuti: [{ telegram_user_id: 909, username: 'nou', first_name: 'Dan', last_name: null, created_at: 'x' }],
      })
    );
    randeaza();
    await screen.findByText(/Conturi de Telegram nelegate/);
    fireEvent.change(screen.getByLabelText('Membrul de care se leagă contul lui Dan'), { target: { value: 'fara' } });
    fireEvent.click(screen.getByRole('button', { name: 'Leagă' }));
    await waitFor(() => expect(api.leagaCont).toHaveBeenCalledWith('tok', 909, 'fara'));
  });

  it('reîncearcă profilul unui nou venit și cere confirmarea potrivirii sugerate', async () => {
    const baza = dateSala();
    api.incarcaSala.mockResolvedValue(dateSala({
      membri: baza.membri.map(m => m.id === 'fara' ? { ...m, full_name: 'Dan Exemplu' } : m),
      necunoscuti: [{ telegram_user_id: 909, username: 'nou', first_name: 'Dan', last_name: null, created_at: 'x' }],
    }));
    let cereri = 0;
    server.use(rpcHandler('admin_sala_onboarding_profile', async ({ request }) => {
      expect(await request.json()).toEqual({ p_token: 'tok', p_telegram_id: 909 });
      if (++cereri === 1) return HttpResponse.json({ message: 'Indisponibil' }, { status: 500 });
      return HttpResponse.json({ full_name: 'Dan Exemplu', training_goal: 'Primii 5 km', birth_date: '2000-02-29' });
    }));
    randeaza();
    const profil = await screen.findByRole('button', { name: 'Profil Telegram' });
    expect(cereri).toBe(0);
    fireEvent.click(profil);
    expect(await screen.findByText('Profilul nu s-a putut încărca.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(await screen.findByText('Primii 5 km')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Selectează fișa lui Dan Exemplu' }));
    expect(api.leagaCont).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Leagă' }));
    await waitFor(() => expect(api.leagaCont).toHaveBeenCalledExactlyOnceWith('tok', 909, 'fara'));
  });

  it('unirea nu se poate confirma cu același membru pe ambele poziții', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(screen.getByRole('button', { name: /Unește doi membri/ }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Păstrează'), { target: { value: 'ana' } });
    fireEvent.change(dialog.getByLabelText('Duplicatul (dispare)'), { target: { value: 'ana' } });
    expect((dialog.getByRole('button', { name: 'Unește' }) as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.getByText('Alege doi membri diferiți.')).toBeTruthy();
  });

  it('nu există nicio acțiune de ștergere definitivă', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    expect(screen.queryByRole('button', { name: /Șterge|Elimină/ })).toBeNull();
  });
});

describe('Membrii grupului — editarea, conturile, unirea', () => {
  it('editarea trimite numele, contul, starea și adminul', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(within(randul('Ion')).getByRole('button', { name: 'Editează' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Nume'), { target: { value: 'Ion Ceban' } });
    fireEvent.change(dialog.getByLabelText('Utilizator Telegram'), { target: { value: 'ion_c' } });
    fireEvent.change(dialog.getByLabelText('Stare'), { target: { value: 'paused' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Salvează' }));
    await waitFor(() =>
      expect(api.salveazaMembru).toHaveBeenCalledWith('tok', 'ion', {
        nume: 'Ion Ceban',
        telegramId: 1003,
        telegramUser: 'ion_c',
        status: 'paused',
        admin: false,
      })
    );
  });

  it.each([
    ['un nume de o literă', 'Nume', 'I'],
    ['un id de Telegram cu litere', 'Id Telegram', '12a'],
    ['un utilizator cu caractere HTML', 'Utilizator Telegram', '<b>'],
  ])('%s blochează salvarea', async (_, camp, valoare) => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(within(randul('Ion')).getByRole('button', { name: 'Editează' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText(camp), { target: { value: valoare } });
    expect((dialog.getByRole('button', { name: 'Salvează' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('un cont nelegat devine membru nou, cu numele din Telegram', async () => {
    api.incarcaSala.mockResolvedValue(
      dateSala({
        necunoscuti: [{ telegram_user_id: 909, username: 'nou', first_name: 'Dan', last_name: null, created_at: 'x' }],
      })
    );
    randeaza();
    fireEvent.click(await screen.findByRole('button', { name: 'Membru nou' }));
    await waitFor(() => expect(api.membruDinCont).toHaveBeenCalledWith('tok', 909, 'Dan'));
  });

  it('unirea spune cine rămâne și trimite perechea aleasă', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(screen.getByRole('button', { name: /Unește doi membri/ }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Păstrează'), { target: { value: 'ana' } });
    fireEvent.change(dialog.getByLabelText('Duplicatul (dispare)'), { target: { value: 'ion' } });
    expect(screen.getByRole('dialog').textContent).toMatch(/Rămâne.*Ana/);
    fireEvent.click(dialog.getByRole('button', { name: 'Unește' }));
    await waitFor(() => expect(api.unesteMembri).toHaveBeenCalledWith('tok', 'ana', 'ion'));
  });

  it('textul conturilor nelegate nu mai spune că voturile lor nu se numără', async () => {
    api.incarcaSala.mockResolvedValue(
      dateSala({
        necunoscuti: [{ telegram_user_id: 909, username: 'nou', first_name: 'Dan', last_name: null, created_at: 'x' }],
      })
    );
    randeaza();
    const sectiune = (await screen.findByRole('heading', { name: /Conturi de Telegram nelegate/ })).closest('section') as HTMLElement;
    expect(sectiune.textContent).toContain('Au intrat în grup');
    expect(sectiune.textContent).not.toContain('nu se numără');
  });
});

 it('arată implicit numai apartenența confirmată, independent de starea la antrenamente', async () => {
  api.incarcaSala.mockResolvedValue(dateSala({ membri: [
    membruSala('prezent', { status: 'paused', telegram_membership: 'in_group' }),
    membruSala('plecat', { status: 'active', telegram_membership: 'left' }),
    membruSala('necunoscut', { telegram_membership: 'unknown' }),
  ] }));
  randeaza();
  await screen.findByText('Prezent');
  expect(screen.queryByText('Plecat')).toBeNull();
  expect(screen.queryByText('Necunoscut')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Arhivă/ }));
  expect(screen.getByText('Plecat')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^Neverificați/ }));
  expect(screen.getByText('Necunoscut')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Verifică apartenența' }));
  await waitFor(() => expect(api.verificaMembri).toHaveBeenCalledWith('tok'));
});


it('arhivează persoanele ieșite inclusiv cu erori, fără să piardă avertizările', async () => {
  api.incarcaSala.mockResolvedValue(dateSala({ membri: [
    membruSala('prezent', { telegram_membership: 'in_group' }),
    membruSala('plecat', { telegram_membership: 'left' }),
    membruSala('blocat', { telegram_membership: 'kicked' }),
    membruSala('necunoscut', { telegram_membership: 'unknown' }),
  ], scoateri: [comandaSala({ action: 'kick_member', member_id: 'blocat', status: 'failed', result: 'Deblochează manual în Telegram.' })] }));
  randeaza();
  await screen.findByText('Prezent');
  expect(screen.queryByText('Blocat')).toBeNull();
  expect(screen.queryByRole('heading', { name: /Scoateri eșuate/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Membri curenți/ }));
  expect(screen.getByText('Necunoscut')).toBeTruthy();
  expect(screen.queryByText('Plecat')).toBeNull();
  expect(screen.queryByText('Blocat')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Arhivă/ }));
  expect(screen.getByText('Plecat')).toBeTruthy();
  const esuate = (await screen.findByRole('heading', { name: /Scoateri eșuate/ })).closest('section') as HTMLElement;
  expect(within(esuate).getByText(/Deblochează manual/)).toBeTruthy();
  expect(screen.queryByText('Prezent')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^În grup/ }));
  expect(screen.queryByText('Blocat')).toBeNull();
  expect(api.scoateDinGrup).not.toHaveBeenCalled();
});


describe('Date de naștere în lista membrilor', () => {
  it('arată sursa fiecărei date salvate, fără să citească data exactă, și filtrează membrii', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    api.incarcaSituatieAniversari.mockResolvedValue([
      { member_id: 'ion', source: 'telegram' },
      { member_id: 'ana', source: 'manual' },
      { member_id: 'maria', source: 'legacy' },
    ]);
    randeaza();

    await screen.findByText('Zi de naștere: Din Telegram');
    expect(within(randul('Ion')).getByText('Zi de naștere: Din Telegram')).toBeTruthy();
    expect(within(randul('Ana')).getByText('Zi de naștere: Introdusă manual')).toBeTruthy();
    expect(within(randul('Maria')).getByText('Zi de naștere: Din profilul anterior')).toBeTruthy();
    expect(within(randul('Roma')).getByText('Zi de naștere: Fără dată')).toBeTruthy();

    const filtru = screen.getByRole('combobox', { name: 'Zi de naștere' });
    fireEvent.change(filtru, { target: { value: 'cu-data' } });
    expect(screen.getByText('Ion')).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.getByText('Maria')).toBeTruthy();
    expect(screen.queryByText('Roma')).toBeNull();

    fireEvent.change(filtru, { target: { value: 'telegram' } });
    expect(screen.getByText('Ion')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();
    expect(screen.queryByText('Maria')).toBeNull();
    expect(screen.queryByText('Roma')).toBeNull();

    fireEvent.change(filtru, { target: { value: 'manual' } });
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.queryByText('Ion')).toBeNull();
    fireEvent.change(filtru, { target: { value: 'legacy' } });
    expect(screen.getByText('Maria')).toBeTruthy();
    expect(screen.queryByText('Ana')).toBeNull();

    fireEvent.change(filtru, { target: { value: 'fara-data' } });
    expect(screen.getByText('Roma')).toBeTruthy();
    expect(screen.queryByText('Ion')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Neverificați/ }));
    expect(within(randul('Fara')).getByText('Zi de naștere: Fără cont Telegram legat')).toBeTruthy();
    fireEvent.change(filtru, { target: { value: 'cu-data' } });
    expect(screen.queryByText('Fara')).toBeNull();
    fireEvent.change(filtru, { target: { value: 'toate' } });
    expect(screen.getByText('Fara')).toBeTruthy();

    expect(api.incarcaSituatieAniversari).toHaveBeenCalledExactlyOnceWith('tok', expect.any(AbortSignal));
    expect(api.incarcaAniversare).not.toHaveBeenCalled();
  });

  it('păstrează lista la vedere fără să confunde încărcarea sau lipsa migrării cu lipsa datelor', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    let raspunde!: (valoare: 'migrare_lipsa') => void;
    api.incarcaSituatieAniversari.mockReturnValue(new Promise((rezolva) => { raspunde = rezolva; }));
    randeaza();

    await screen.findByText('Ion');
    const filtru = screen.getByRole('combobox', { name: 'Zi de naștere' }) as HTMLSelectElement;
    expect(filtru.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toMatch(/Se încarcă/);
    expect(screen.queryByText('Zi de naștere: Fără dată')).toBeNull();

    raspunde('migrare_lipsa');
    await screen.findByText(/după aplicarea migrării pentru aniversări/);
    expect(screen.getByText('Ion')).toBeTruthy();
    expect(filtru.disabled).toBe(true);
    expect(screen.queryByText('Zi de naștere: Fără dată')).toBeNull();
  });
});

describe('Ziua de naștere a unui membru', () => {
  const deschide = async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    fireEvent.click(within(randul('Ion')).getByRole('button', { name: 'Zi de naștere' }));
    return within(screen.getByRole('dialog', { name: 'Zi de naștere: Ion' }));
  };

  it('citește data Telegram și salvează corectura fără să schimbe urările', async () => {
    api.incarcaSituatieAniversari.mockResolvedValueOnce([{ member_id: 'ion', source: 'telegram' }]);
    api.incarcaAniversare.mockResolvedValue({ day: 12, month: 2, source: 'telegram', enabled: false });
    api.salveazaAniversare.mockImplementationOnce(async () => {
      api.incarcaSituatieAniversari.mockResolvedValue([{ member_id: 'ion', source: 'manual' }]);
    });
    const dialog = await deschide();
    const ziua = await dialog.findByLabelText('Zi');
    expect((ziua as HTMLInputElement).value).toBe('12');
    expect((dialog.getByRole('button', { name: 'Salvează' }) as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.getByText(/Urările în grup sunt oprite\./)).toBeTruthy();
    expect(api.incarcaAniversare).toHaveBeenCalledWith('tok', 'ion', expect.any(AbortSignal));
    fireEvent.change(ziua, { target: { value: '29' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Salvează' }));
    await waitFor(() => expect(api.salveazaAniversare).toHaveBeenCalledWith('tok', 'ion', 1003, 29, 2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(randul('Ion')).getByText('Zi de naștere: Introdusă manual')).toBeTruthy();
    expect(api.salveazaMembru).not.toHaveBeenCalled();
  });

  it('păstrează corectura la refuz și permite ștergerea datei salvate', async () => {
    api.incarcaAniversare.mockResolvedValue({ day: 12, month: 2, source: 'manual', enabled: true });
    api.salveazaAniversare.mockRejectedValueOnce(new Error('birthday_invalid'));
    const dialog = await deschide();
    const ziua = await dialog.findByLabelText('Zi');
    const salveaza = dialog.getByRole('button', { name: 'Salvează' }) as HTMLButtonElement;
    fireEvent.change(ziua, { target: { value: '30' } });
    expect(salveaza.disabled).toBe(true);
    fireEvent.change(ziua, { target: { value: '28' } });
    fireEvent.click(salveaza);
    await waitFor(() => expect(api.salveazaAniversare).toHaveBeenCalledWith('tok', 'ion', 1003, 28, 2));
    expect((ziua as HTMLInputElement).value).toBe('28');
    const sterge = dialog.getByRole('button', { name: 'Elimină data' }) as HTMLButtonElement;
    await waitFor(() => expect(sterge.disabled).toBe(false));
    fireEvent.click(sterge);
    await waitFor(() => expect(api.salveazaAniversare).toHaveBeenLastCalledWith('tok', 'ion', 1003, null, null));
  });

  it('afișează lipsa migrării și nu permite editarea', async () => {
    api.incarcaAniversare.mockResolvedValue('migrare_lipsa');
    const dialog = await deschide();
    expect(await dialog.findByText(/migrării pentru aniversări/)).toBeTruthy();
    expect(dialog.queryByRole('button', { name: 'Salvează' })).toBeNull();
    expect(api.salveazaAniversare).not.toHaveBeenCalled();
  });

  it('arată acțiunea numai pentru membrii cu un cont Telegram legat', async () => {
    api.incarcaSala.mockResolvedValue(dateSala());
    randeaza();
    await screen.findByText('Ion');
    expect(within(randul('Ion')).getByRole('button', { name: 'Zi de naștere' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Neverificați/ }));
    expect(within(randul('Fara')).queryByRole('button', { name: 'Zi de naștere' })).toBeNull();
  });
});
