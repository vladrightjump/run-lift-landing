import { useState, type FormEvent, type RefObject } from 'react';
import { saveGoogleMember } from '../../../shared/lib/googleMember';
import { memberRequest, type Portal } from '../../../shared/lib/member';
import { attachEmail, memberLoginMessage } from '../../../shared/lib/memberLogin';
import { Field } from '../../../shared/ui/Field';
import { Button } from '../../../shared/ui/Button';
import { Mesaj, type Raspuns } from './Mesaj';
import kit from './Kit.module.css';

/** Emailul adăugat unui cont deschis din Telegram. Dacă adresa are deja cont, omul decide dacă le unește. */
export function AdaugaEmail({ member, update, sectiune }: {
  member: Portal; update: (value: Portal) => void; sectiune: RefObject<HTMLElement | null>;
}) {
  const [pas, setPas] = useState<'adresa' | 'cod' | 'unire'>('adresa');
  const [email, setEmail] = useState('');
  const [cod, setCod] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState<Raspuns>();

  async function trimite(actiune: 'attach' | 'attach_confirm' | 'attach_combine') {
    setOcupat(true);
    setMesaj(undefined);
    try {
      const raspuns = await attachEmail(member.user_id, actiune, email, cod);
      if ('sent' in raspuns) { setCod(''); setPas('cod'); setMesaj({ ok: true, text: `Am trimis codul la ${email.trim()}. Este valabil 10 minute. Verifică și dosarul Spam.` }); }
      else if (raspuns.status === 'exists') setPas('unire');
      // Sesiunea veche a dispărut odată cu contul unit; cea nouă reîncarcă pagina contului.
      else if (raspuns.status === 'combined') saveGoogleMember(raspuns);
      else {
        // Adresa e salvată; dacă recitirea cade, următoarea reîncărcare arată restul.
        update(await memberRequest(member.user_id, 'read').catch(() => ({ ...member, email: email.trim().toLowerCase() })));
      }
    } catch (error) {
      if (actiune === 'attach_combine') setPas('cod');
      setMesaj({ text: memberLoginMessage(error) });
    } finally { setOcupat(false); }
  }
  const alta = () => { setPas('adresa'); setCod(''); setMesaj(undefined); };
  function submit(event: FormEvent) {
    event.preventDefault();
    void trimite(pas === 'adresa' ? 'attach' : 'attach_confirm');
  }

  return <section className={kit.sectiune} ref={sectiune} tabIndex={-1} aria-label="Adaugă un email">
    <h2>{pas === 'unire' ? 'Ai deja un cont' : 'Adaugă un email'}</h2>
    {pas === 'unire' ? <>
      <p role="status">Există deja un cont cu {email.trim()}. Le poți uni într-unul singur: antrenamentele, recordurile și răspunsurile din ambele rămân.</p>
      <p>Se păstrează numele și obiectivele din contul cu email. Unirea nu poate fi anulată.</p>
      <div className={kit.actiuni}>
        <Button compact size="large" disabled={ocupat} onClick={() => void trimite('attach_combine')}>{ocupat ? 'Se unesc…' : 'Unește conturile'}</Button>
        <Button compact variant="secondary" size="small" disabled={ocupat} onClick={alta}>Nu le uni</Button>
      </div>
    </> : <>
      {pas === 'adresa' && <p>Acum intri în cont doar din Telegram. Cu un email poți intra și fără bot, iar înscrierile făcute cu el apar aici.</p>}
      <form className={kit.form} onSubmit={submit}>
        {pas === 'adresa' ? <Field compact key="adresa" label="Adresa de email" type="email" autoComplete="email" autoCapitalize="none" required maxLength={254}
          placeholder="nume@exemplu.md" value={email} readOnly={ocupat} onChange={(e) => setEmail(e.target.value)} />
          : <Field compact key="cod" label="Cod din email" type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            placeholder="000000" required value={cod} readOnly={ocupat} onChange={(e) => setCod(e.target.value)} />}
        <div className={kit.actiuni}>
          <Button compact size="large" type="submit" disabled={ocupat}>{ocupat ? 'Se verifică…' : pas === 'adresa' ? 'Trimite codul' : 'Confirmă emailul'}</Button>
          {pas === 'cod' && <>
            <Button compact variant="secondary" size="small" disabled={ocupat} onClick={() => void trimite('attach')}>Retrimite codul</Button>
            <Button compact variant="secondary" size="small" disabled={ocupat} onClick={alta}>Schimbă emailul</Button></>}
        </div>
      </form>
    </>}
    <Mesaj mesaj={mesaj} />
  </section>;
}
