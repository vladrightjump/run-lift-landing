import { memberAccountsEnabled } from '../../../../shared/lib/memberAccess';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onlineProgramHasGaps, parseOnlineProgram, type OnlineProgram } from '../../../../shared/content/onlineProgram';
import { rpc } from '../../../../shared/lib/rpc';
import { Dialog } from '../../../../shared/ui/Dialog';
import { OnlineProgramReader } from '../../../../shared/ui/OnlineProgramReader';
import adminRoot from '../../components/RadacinaAdmin.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import styles from './AdminOnlineProgram.module.css';

type Guard = (() => boolean) | null;
type Action = 'draft' | 'publish' | 'withdraw';
type ProgramDocument = {
  revision: number;
  draft: OnlineProgram | null;
  published: OnlineProgram | null;
};

const LEAVE = 'Ai modificări nesalvate în program. Continui fără să le salvezi?';
const CONFLICT = 'Programul a fost modificat în altă sesiune. Reîncarcă documentul înainte de a salva.';
const MAX_IMPORT_BYTES = 1_500_000;
const ghost = adminRoot['admin-btn-ghost'];
const accent = adminStyles['admin-btn-accent'];
const messages: Record<Action, string> = {
  draft: 'Ciorna programului a fost salvată.',
  publish: 'Programul a fost publicat.',
  withdraw: 'Programul a fost retras.',
};

function readDocument(value: unknown): ProgramDocument {
  if (!value || typeof value !== 'object') throw new Error('program_response_invalid');
  const row = value as Record<string, unknown>;
  const draft = parseOnlineProgram(row.draft);
  const published = parseOnlineProgram(row.published);
  const { revision } = row;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0
    || (!draft && row.draft !== null) || (!published && row.published !== null)
    || (published && onlineProgramHasGaps(published))) {
    throw new Error('program_response_invalid');
  }
  return { revision, draft, published };
}

async function loadDocument(token: string, signal: AbortSignal) {
  return readDocument(await rpc<unknown>('admin_read_online_program', { p_token: token }, signal));
}

async function saveDocument(token: string, revision: number, action: Action, program: OnlineProgram | null) {
  return readDocument(await rpc<unknown>('admin_write_online_program', {
    p_token: token, p_revision: revision, p_program: program, p_action: action,
  }));
}

function parseInput(text: string): OnlineProgram | null {
  if (!text || text.length > MAX_IMPORT_BYTES) return null;
  try {
    return parseOnlineProgram(JSON.parse(text));
  } catch {
    return null;
  }
}

export function AdminOnlineProgram({ register }: { register: (guard: Guard) => void }) {
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const { date, eroare, reincarca } = useAdminResource(loadDocument, null, { queryKey: ['site', 'online-program'] });
  const write = useAdminMutation(saveDocument);
  const [saved, setSaved] = useState<ProgramDocument | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirmation, setConfirmation] = useState<'publish' | 'withdraw' | null>(null);
  const active = useRef(false);

  const doc = saved ?? date;
  const base = doc?.draft ?? doc?.published;
  const storedText = useMemo(() => {
    if (!base) return '';
    const formatted = JSON.stringify(base, null, 2);
    return formatted.length <= MAX_IMPORT_BYTES ? formatted : JSON.stringify(base);
  }, [base]);
  const text = edited ?? storedText;
  const program = useMemo(() => edited === null ? base ?? null : parseInput(edited), [base, edited]);
  const canChange = doc !== null && !busy;
  const dirty = edited !== null && text !== storedText;
  const incomplete = program !== null && onlineProgramHasGaps(program);
  const publishedJson = useMemo(() => JSON.stringify(doc?.published), [doc?.published]);
  const programJson = useMemo(() => JSON.stringify(program), [program]);
  const draftJson = useMemo(() => JSON.stringify(doc?.draft), [doc?.draft]);
  const hasSavedDraft = doc?.draft && draftJson !== publishedJson;
  const dirtyRef = useRef(dirty);
  useLayoutEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useEffect(() => {
    register(() => !active.current && (!dirtyRef.current || window.confirm(LEAVE)));
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (active.current || dirtyRef.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      register(null);
    };
  }, [register]);

  const importFile = async (file: File) => {
    if (!canChange || active.current) return;
    setError('');
    if (file.size > MAX_IMPORT_BYTES) {
      setError('Fișierul nu poate depăși 1,5 MB.');
      return;
    }
    active.current = true;
    setBusy(true);
    try {
      const contents = await file.text();
      const imported = parseInput(contents);
      if (imported) setEdited(contents);
      else setError('Fișierul trebuie să conțină un program JSON valid.');
    } catch {
      setError('Fișierul nu a putut fi citit.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  const persist = async (action: Action) => {
    if (!doc || active.current || conflict) return;
    if (action === 'withdraw' ? !doc.published : (!program || (action === 'publish' && incomplete))) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      setSaved(await write(token, doc.revision, action, action === 'withdraw' ? null : program));
      if (action !== 'withdraw') setEdited(null);
      showToast({ kind: 'success', msg: messages[action] });
    } catch (err) {
      if (onAuthError(err)) return;
      const changed = err instanceof Error && err.message.includes('program_conflict');
      setConflict(changed);
      setError(changed ? '' : 'Modificarea nu a putut fi confirmată. Verifică legătura și încearcă din nou.');
    } finally {
      setConfirmation(null);
      active.current = false;
      setBusy(false);
    }
  };

  const reload = async () => {
    if (active.current || (dirty && !window.confirm(LEAVE))) return;
    active.current = true;
    setBusy(true);
    try {
      if (await reincarca()) {
        setSaved(null);
        setEdited(null);
        setConflict(false);
        setError('');
      } else setError('Programul nu a putut fi reîncărcat.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  return (
    <section className={styles.program} aria-labelledby="online-program-heading">
      <header className={styles.heading}>
        <div>
          <h3 id="online-program-heading">Conținutul programului</h3>
          <p>Importă săptămânile și verifică ce vor vedea sportivii.</p>
        </div>
        <div className={styles.status} role="status">
          <strong>{doc ? doc.published ? 'Program publicat' : 'Program ascuns' : eroare ? 'Program indisponibil' : 'Se încarcă…'}</strong>
          {dirty ? <span>Modificări nesalvate</span> : hasSavedDraft && <span>Ciornă salvată</span>}
        </div>
      </header>

      {(error || eroare || conflict) && (
        <div className={styles.notice}>
          <p role="alert">{error || (conflict ? CONFLICT : 'Programul nu a putut fi încărcat.')}</p>
          {(conflict || eroare) && (
            <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={busy}
              onClick={() => void reload()}>Reîncarcă programul</button>
          )}
        </div>
      )}

      <div className={styles.editor}>
        <label className={styles.import}>
          Importă fișier JSON
          <input type="file" accept=".json,application/json" disabled={!canChange} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importFile(file);
          }} />
        </label>
        <label className={styles.input}>
          Conținut JSON
          <textarea value={text} disabled={!canChange} rows={9} spellCheck={false}
            aria-invalid={!!text && !program} onChange={event => {
              setEdited(event.target.value);
              if (!conflict) setError('');
            }} />
        </label>
        {text && !program && <p className={styles.problem} role="status">Fișierul sau textul trebuie să conțină un program JSON valid.</p>}
        {incomplete && <p className={styles.problem} role="status">Zilele neverificate pot fi salvate în ciornă. Verifică-le înainte de publicare.</p>}
        {program && <p className={styles.summary}>{program.title} · {program.weeks.length} {program.weeks.length === 1 ? 'săptămână' : 'săptămâni'}</p>}
      </div>

      <div className={styles.actions}>
        {doc?.published && <a className={ghost} data-css="admin-btn-ghost" href="/antrenamente-online" target="_blank" rel="noopener">{memberAccountsEnabled ? 'Vezi pagina sportivilor' : 'Vezi programul public'} ↗</a>}
        <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={!program || busy}
          onClick={() => setPreview(true)}>Previzualizează programul</button>
        <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={!program || !canChange || !dirty || conflict}
          onClick={() => void persist('draft')}>Salvează ciorna</button>
        {doc?.published && (
          <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={!canChange || conflict}
            onClick={() => setConfirmation('withdraw')}>Retrage programul</button>
        )}
        <button type="button" className={accent} data-css="admin-btn-accent" disabled={!program || !canChange || incomplete || conflict || programJson === publishedJson}
          onClick={() => setConfirmation('publish')}>Publică programul</button>
      </div>

      {preview && program && (
        <Dialog titlu="Previzualizare program" clasa={styles.preview} onInchide={() => setPreview(false)}>
          <OnlineProgramReader program={program} preview />
          <div className={styles.confirmActions}>
            <button type="button" className={ghost} data-css="admin-btn-ghost"
              onClick={() => setPreview(false)}>Închide previzualizarea</button>
          </div>
        </Dialog>
      )}

      {confirmation && (
        <Dialog titlu={confirmation === 'publish' ? 'Publici programul?' : 'Retragi programul?'} rol="alertdialog"
          onInchide={() => { if (!active.current) setConfirmation(null); }}>
          <p>{confirmation === 'publish'
            ? memberAccountsEnabled
              ? 'Programul complet va fi disponibil numai sportivilor cu acces online activ.'
              : 'Programul complet va fi disponibil oricărui vizitator, prin pagina Antrenamente online.'
            : 'Programul va dispărea de pe site. Ciorna rămâne disponibilă în editor.'}</p>
          <div className={styles.confirmActions}>
            <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={busy}
              onClick={() => setConfirmation(null)}>Renunță</button>
            <button type="button" className={accent} data-css="admin-btn-accent" disabled={busy}
              onClick={() => void persist(confirmation)}>
              {confirmation === 'publish' ? 'Confirmă publicarea' : 'Confirmă retragerea'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
