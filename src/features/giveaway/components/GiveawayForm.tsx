import styles from './GiveawayForm.module.css';
import type { MouseEventHandler, Ref } from 'react';
import { momentComplet } from '../../../shared/lib/formatare';
import { Button } from '../../../shared/ui/Button';
import { Checkbox, Field, FormError } from '../../../shared/ui/Field';
import { FormResult } from '../../../shared/ui/FormResult';
import { LinkPolitica } from '../../confidentialitate';
import { useGiveawayForm } from '../hooks/useGiveawayForm';

type Props = {
  /** Sfârșitul înscrierilor, când e programat. */
  sfarsit: string | null;
  /** Serverul a refuzat trimiterea fiindcă giveaway-ul s-a închis între timp. */
  onInchis: () => void;
  bifaRegulament?: Ref<HTMLInputElement>;
  onRegulament?: MouseEventHandler<HTMLAnchorElement>;
};

/**
 * Formularul de participare și cele două răspunsuri care îl înlocuiesc:
 * „ești înscris" și „ești deja înscris".
 *
 * Perioada și dublurile le decide serverul; formularul doar le arată. Capcana
 * anti-bot stă în `<form>`, ca la celelalte formulare publice (vezi
 * `tests/unit/antiBotSurfaces.test.tsx`).
 */
export const GiveawayForm = ({ sfarsit, onInchis, bifaRegulament, onRegulament }: Props) => {
  const { draft, setField, errors, state, eroare, submit, hpProps } = useGiveawayForm();

  if (state === 'success' || state === 'duplicate') {
    const inscris = state === 'success';
    return (
      <FormResult title={inscris ? 'Ești în giveaway!' : 'Ești deja în giveaway'} data-css="gw-result">
        <p>
          {inscris ? (
            <>
              Am primit participarea ta. Câștigătorul e ales după{' '}
              {sfarsit ? momentComplet(sfarsit) : 'închiderea înscrierilor'} și e anunțat pe pagina noastră de Instagram.
            </>
          ) : (
            <>
              Am găsit deja o participare cu aceste date. O persoană participă o singură dată, deci nu mai
              ai nimic de făcut.
            </>
          )}
        </p>
        <a className={styles['gw-rules-link']} href="#regulament" aria-haspopup="dialog" onClick={onRegulament}>
          Citește regulamentul
        </a>
      </FormResult>
    );
  }

  return (
    <form
      className={styles['gw-form']}
      data-css="gw-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit(e.currentTarget).then((rezultat) => {
          if (rezultat === 'closed') onInchis();
        });
      }}
    >
      {/* Capcană anti-bot — invizibilă; verificată pe server. */}
      <input type="text" {...hpProps} />

      <Field
        label="Nume și prenume"
        data-css="gw-field"
        type="text"
        placeholder="Ana Popescu"
        autoComplete="name"
        invalid={errors.nume}
        value={draft.nume}
        onChange={(e) => setField('nume', e.target.value)}
      />
      <Field
        label="Telefon"
        data-css="gw-field"
        type="tel"
        placeholder="069 123 456"
        autoComplete="tel"
        invalid={errors.telefon}
        value={draft.telefon}
        onChange={(e) => setField('telefon', e.target.value)}
      />
      <Field
        label="Email"
        data-css="gw-field"
        type="email"
        placeholder="email@exemplu.md"
        autoComplete="email"
        invalid={errors.email}
        value={draft.email}
        onChange={(e) => setField('email', e.target.value)}
      />
      <Field
        label="Instagram"
        data-css="gw-field"
        type="text"
        placeholder="@contul.tău"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        invalid={errors.instagram}
        value={draft.instagram}
        onChange={(e) => setField('instagram', e.target.value)}
      />

      <Checkbox
        data-css="gw-check"
        ref={bifaRegulament}
        invalid={errors.acordRegulament}
        checked={draft.acordRegulament}
        onChange={(e) => setField('acordRegulament', e.target.checked)}
      >
        Am citit și accept{' '}
        <a className={styles['gw-rules-link']} href="#regulament" aria-haspopup="dialog" onClick={onRegulament}>
          regulamentul
        </a>.
      </Checkbox>
      <Checkbox
        data-css="gw-check"
        checked={draft.acordContact}
        onChange={(e) => setField('acordContact', e.target.checked)}
      >
        Vreau să primesc de la Run + Lift vești despre evenimente și antrenamente. Opțional.
      </Checkbox>

      {eroare && <FormError data-css="gw-error">{eroare}</FormError>}

      <Button type="submit" fullWidth data-css="gw-submit" disabled={state === 'loading'}>
        {state === 'loading' ? 'Se trimite…' : 'Intră în giveaway'}
      </Button>
      <LinkPolitica />
    </form>
  );
};
