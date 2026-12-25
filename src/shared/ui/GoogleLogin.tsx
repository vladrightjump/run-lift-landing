import { useEffect, useRef, useState } from 'react';
import { googleClientId } from '../lib/memberAccess';
import { SUPABASE } from '../lib/backend';
import styles from './GoogleLogin.module.css';

type GoogleId = {
  initialize: (options: {client_id: string; nonce: string; callback: (r: {credential: string}) => void}) => void;
  renderButton: (container: HTMLElement, options: Record<string, string>) => void;
};
type Result = { token: string; user_id?: string } | { ticket: string; email: string };
let loading: Promise<GoogleId> | undefined;
function loadGoogle() {
  return loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const api = (window as Window & {google?: {accounts?: {id?: GoogleId}}}).google?.accounts?.id;
      if (api) resolve(api);
      else reject();
    };
    script.onerror = () => reject();
    document.head.append(script);
  }).catch(error => { loading = undefined; throw error; });
}

/**
 * Tema oficială potrivită fundalului: `/cont` e întunecat, `/admin` e deschis. Interiorul
 * butonului e un iframe Google, deci tema e singura cale de a-i schimba culorile.
 */
const teme = {member:'outline_dark', admin:'outline'};

export function GoogleLogin({kind, rotund = false, onSuccess, alone = false}: {
  kind: 'admin' | 'member'; onSuccess: (result: Result) => void;
  /** Capete rotunde, pe paginile în tema „linii". */
  rotund?: boolean;
  /** Fără „sau”, când butonul e singura cale de pe ecran. */
  alone?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(() => crypto.randomUUID());
  useEffect(() => {
    const container = host.current!;
    const controller = new AbortController();
    const {signal} = controller;
    let used = false;
    async function signIn(credential: string) {
      if (signal.aborted || used) return;
      used = true;
      setBusy(true);
      try {
        const response = await fetch(SUPABASE.url + '/functions/v1/google-signin', {
          method: 'POST', signal, cache: 'no-store',
          headers: { apikey: SUPABASE.publishableKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({kind, credential, nonce}),
        });
        const data = await response.json();
        if (signal.aborted) return;
        if (response.ok && (kind === 'admin' ? data.token || (data.ticket && data.email) : data.token && data.user_id)) {
          onSuccess(data);
        } else if (data.error === 'restricted') {
          setError('Acest cont Google nu are acces de organizator. Alege contul cu adresa invitată sau folosește utilizatorul și parola.');
        } else if (data.error === 'email_taken') {
          setError('Adresa acestui cont Google are deja un profil Run + Lift. Intră cu emailul și parola.');
        } else if (data.error === 'mailbox') {
          setError('Folosește o adresă Gmail sau Google Workspace pentru a confirma căsuța de email.');
        } else throw new Error();
      } catch {
        if (!signal.aborted) setError(kind === 'admin' ? 'Conectarea cu Google a eșuat. Poți folosi utilizatorul și parola.'
          : 'Conectarea cu Google a eșuat. Poți folosi emailul și parola.');
      } finally { if (!signal.aborted) setBusy(false); }
    }
    void loadGoogle().then(api => {
      if (signal.aborted) return;
      api.initialize({client_id: googleClientId, nonce: kind + '-' + nonce, callback: r => void signIn(r.credential)});
      const render = () => {
        // Lățimea dinainte de mărire: `clientWidth` nu vede `transform`-ul din CSS.
        const width = Math.min(400, container.clientWidth || 400);
        container.replaceChildren();
        api.renderButton(container, {
          theme:teme[kind], size:'large', locale:'ro', text:'continue_with', logo_alignment:'center', shape:rotund ? 'pill' : 'rectangular', width:String(width),
        });
      };
      render();
      if (typeof ResizeObserver !== 'undefined') {
        let width = container.clientWidth;
        const observer = new ResizeObserver(() => {
          if (!signal.aborted && container.clientWidth && width !== container.clientWidth) {
            width = container.clientWidth;
            render();
          }
        });
        observer.observe(container);
        signal.addEventListener('abort', () => observer.disconnect(), {once:true});
      }
    }).catch(() => { if (!signal.aborted) setError('Butonul Google nu s-a putut încărca. Verifică conexiunea sau un blocant de reclame.'); });
    return () => { controller.abort(); container.replaceChildren(); };
  }, [kind, rotund, onSuccess, nonce]);
  return <>
    {!alone && <div className={styles.separator}>sau</div>}
    <div className={styles.google}>
    <div className={styles.cadru} data-kind={kind} hidden={busy || !!error}><div ref={host} /></div>
    {busy && <p role="status">Se verifică contul Google…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => {
      setError(''); setNonce(crypto.randomUUID());
    }}>Încearcă din nou</button></p>}
  </div></>;
}
