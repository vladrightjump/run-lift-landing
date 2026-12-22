import { useState, type FormEvent, type RefObject } from 'react';
import { saveGoogleMember } from '../../../shared/lib/googleMember';
import { memberRequest, type Portal } from '../../../shared/lib/member';
import { attachEmail, memberLoginMessage } from '../../../shared/lib/memberLogin';
import kit from './Kit.module.css';
import formular from './Formular.module.css';

/** Emailul adăugat unui cont deschis din Telegram. Dacă adresa are deja cont, omul decide dacă le unește. */
export function AdaugaEmail({ member, update, sectiune }: {
  member: Portal; update: (value: Portal) => void; sectiune: RefObject<HTMLElement | null>;
}) {
  const [pas, setPas] = useState<'adresa' | 'cod' | 'unire'>('adresa');
  const [email, setEmail] = useState('');
  const [cod, setCod] = useState('');
  const [ocupat, setOcupat] = useState(false);
  const [mesaj, setMesaj] = useState<{ text: string; ok?: boolean }>();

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
      <div className={formular.actiuni}>
        <button type="button" className={kit.principal} disabled={ocupat} onClick={() => void trimite('attach_combine')}>{ocupat ? 'Se unesc…' : 'Unește conturile'}</button>
        <button type="button" className={kit.buton} disabled={ocupat} onClick={alta}>Nu le uni</button>
      </div>
    </> : <>
      {pas === 'adresa' && <p>Acum intri în cont doar din Telegram. Cu un email poți intra și fără bot, iar înscrierile făcute cu el apar aici.</p>}
      <form className={formular.form} onSubmit={submit}>
        {pas === 'adresa' ? <label>Adresa de email<input type="email" autoComplete="email" autoCapitalize="none" required maxLength={254}
          placeholder="nume@exemplu.md" value={email} readOnly={ocupat} onChange={(e) => setEmail(e.target.value)} /></label>
          : <label>Cod din email<input type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            placeholder="000000" required value={cod} readOnly={ocupat} onChange={(e) => setCod(e.target.value)} /></label>}
        <div className={formular.actiuni}>
          <button className={kit.principal} disabled={ocupat}>{ocupat ? 'Se verifică…' : pas === 'adresa' ? 'Trimite codul' : 'Confirmă emailul'}</button>
          {pas === 'cod' && <>
            <button type="button" className={kit.buton} disabled={ocupat} onClick={() => void trimite('attach')}>Retrimite codul</button>
            <button type="button" className={kit.buton} disabled={ocupat} onClick={alta}>Schimbă emailul</button></>}
        </div>
      </form>
    </>}
    {mesaj && <p role={mesaj.ok ? 'status' : 'alert'} className={mesaj.ok ? kit.reusit : kit.eroare}>{mesaj.text}</p>}
  </section>;
}
