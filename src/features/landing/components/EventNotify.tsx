import { useState } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight';
import { Button } from '../../../shared/ui/Button';
import { Field, FormError } from '../../../shared/ui/Field';
import { useLaunchForm } from '../../inscriere';
import { LinkPolitica } from '../../confidentialitate';
import styles from './EventNotify.module.css';

/** Când nu e niciun eveniment anunțat, omul își lasă emailul și află de următorul. Adresa ajunge în lista de lansare din admin. */
export function EventNotify() {
  const { draft, setField, errors, state, submit, hpProps } = useLaunchForm('lansare', true);
  const [eroare, setEroare] = useState('');
  const [dublat, setDublat] = useState(false);
  const scrie = (camp: 'prenume' | 'email') => ({
    value: draft[camp], invalid: errors[camp], required: true, readOnly: state === 'loading',
    onChange: (e: { target: { value: string } }) => { setField(camp, e.target.value); setEroare(''); },
  });
  const trimite = async (formular: Element) => {
    const raspuns = await submit(formular);
    if (raspuns.kind === 'success') setDublat(raspuns.duplicate);
    else if (raspuns.kind !== 'busy') setEroare(raspuns.message);
  };

  return <section className={styles.anunta} id="urmatorul-eveniment" aria-labelledby="anunta-titlu">
    <div>
      <h2 id="anunta-titlu">Când e următorul eveniment?</h2>
      <p>Lasă-ne emailul și te anunțăm.</p>
    </div>
    {state === 'success'
      ? <p className={styles.gata} role="status">{dublat ? 'Ești deja pe listă.' : 'Mai e un pas: confirmă adresa din emailul pe care ți l-am trimis.'}</p>
      : <form noValidate onSubmit={(e) => { e.preventDefault(); void trimite(e.currentTarget); }}>
        <input type="text" {...hpProps} />
        <Field compact label="Prenume" type="text" autoComplete="given-name" {...scrie('prenume')} />
        <Field compact label="Email" type="email" autoComplete="email" {...scrie('email')} />
        <Button compact variant="secondary" type="submit" className={styles.button} disabled={state === 'loading'}>
          {state === 'loading' ? 'Se trimite…' : <>Anunță-mă <ArrowRightIcon weight="bold" aria-hidden="true" /></>}
        </Button>
        {eroare && <FormError>{eroare}</FormError>}
        <LinkPolitica />
      </form>}
  </section>;
}
