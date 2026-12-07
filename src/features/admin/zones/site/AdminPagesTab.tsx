import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BLOCK_MOTIONS, EDITORIAL_KINDS, PAGE_SECTION_MAX, SITE_PAGES, blockPublishIssue, initialPageBlocks,
  isEditorialBlock, newEditorialBlock, parsePageBlocks, type EditorialKind, type PageBlock, type PageDocument, type PageId,
} from '../../../../shared/content/sitePages';
import { SECTION_KEYS } from '../../../../shared/content/eventConfig';
import { useEventConfig } from '../../../../shared/lib/useEventConfig';
import { Dialog } from '../../../../shared/ui/Dialog';
import admin from '../../components/RadacinaAdmin.module.css';
import adminStyles from '../../components/AdminStyles.module.css';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminResource } from '../../data/useAdminResource';
import { useAdminMutation } from '../../data/useAdminMutation';
import { AdminPagesCanvas, SYSTEM_BLOCK_NAMES } from './AdminPagesCanvas';
import { PageBlockInspector } from './PageBlockInspector';
import { loadSitePage, writeSitePage } from './sitePagesApi';
import styles from './AdminPagesTab.module.css';

type Guard = (() => boolean) | null;
type MobileView = 'outline' | 'canvas' | 'inspector';
const PANOURI = { outline: 'Structură', canvas: 'Previzualizare', inspector: 'Setări' } as const;
const LEAVE = 'Ai schimbări nesalvate în pagină. Continui fără să le salvezi?';
const aceleasiBlocuri = (left: PageBlock[], right: PageBlock[]) => JSON.stringify(left) === JSON.stringify(right);
const numeBloc = (block: PageBlock) => isEditorialBlock(block) ? block.title.trim() || EDITORIAL_KINDS[block.kind] : SYSTEM_BLOCK_NAMES[block.kind];

const ADAUGA = [
  { kind: 'banner', detail: 'O campanie, un anunț sau o imagine de impact.' },
  { kind: 'copy', detail: 'Un titlu și un text scurt.' },
  { kind: 'story', detail: 'O fotografie Runlift lângă povestea ta.' },
  { kind: 'cta', detail: 'Un link clar către următorul pas.' },
] as const;

function DeviceSwitch({ phone, onChange }: { phone: boolean; onChange: (phone: boolean) => void }) {
  return <div className={styles.segment} role="group" aria-label="Lățimea previzualizării">
    <button type="button" aria-pressed={!phone} onClick={() => onChange(false)}>Desktop</button>
    <button type="button" aria-pressed={phone} onClick={() => onChange(true)}>Telefon</button>
  </div>;
}

export function AdminPagesTab({ inregistreazaGardaIesire }: { inregistreazaGardaIesire: (guard: Guard) => void }) {
  const [page, setPage] = useState<PageId>('event');
  const guard = useRef<Guard>(null);
  const register = useCallback((next: Guard) => {
    guard.current = next;
    inregistreazaGardaIesire(next);
  }, [inregistreazaGardaIesire]);

  return <div className={styles.pages}>
    <header className={styles.heading}>
      <div>
        <h2>Editorul de pagini</h2>
        <p>{SITE_PAGES[page].summary}</p>
      </div>
      <label className={styles.pagePicker}>Pagină
        <select value={page} onChange={event => {
          const next = event.target.value as PageId;
          if (next !== page && (guard.current?.() ?? true)) setPage(next);
        }}>
          <option value="event">Ediție activă</option>
          <option value="launch">Înainte de lansare</option>
          <option value="waiting">Între ediții</option>
        </select>
      </label>
    </header>
    <Workspace key={page} page={page} register={register} />
  </div>;
}

function Workspace({ page, register }: { page: PageId; register: (guard: Guard) => void }) {
  const config = useEventConfig();
  const { token, onAuthError, showToast } = useSesiuneAdmin();
  const load = useCallback((session: string, signal: AbortSignal) => loadSitePage(session, page, signal), [page]);
  const { date, eroare, reincarca } = useAdminResource(load, null, { queryKey: ['site', 'pages', page] });
  const write = useAdminMutation(writeSitePage);
  const [saved, setSaved] = useState<PageDocument | null>(null);
  const [edited, setEdited] = useState<PageBlock[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [view, setView] = useState<MobileView>('outline');
  const [phone, setPhone] = useState(false);
  const [add, setAdd] = useState(false);
  const [preview, setPreview] = useState(false);
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const active = useRef(false);
  const inspector = useRef<HTMLElement>(null);

  const doc = saved ?? date;
  const base = doc?.draft ?? doc?.published ?? initialPageBlocks(page, config.layout);
  const blocks = edited ?? base;
  const selected = blocks.find(block => block.id === selectedId) ?? blocks[0];
  const index = selected ? blocks.indexOf(selected) : -1;
  const dirty = edited !== null && !aceleasiBlocuri(blocks, base);
  const dirtyRef = useRef(dirty);
  useLayoutEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useEffect(() => {
    register(() => !active.current && (!dirtyRef.current || window.confirm(LEAVE)));
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || active.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('beforeunload', onUnload); register(null); };
  }, [register]);

  const normalized = blocks.map(block => isEditorialBlock(block) ? { ...block, href: block.href.trim() } : block);
  const valid = parsePageBlocks(normalized, page);
  const invalidBlock = blocks.findIndex(block => blockPublishIssue(block) !== null);
  const issue = invalidBlock === -1 ? null : blockPublishIssue(blocks[invalidBlock]);
  const problem = issue ?? (!valid ? 'Verifică linkurile și lungimea câmpurilor.' : null);
  const changesToPublish = !doc?.published || !aceleasiBlocuri(normalized, doc.published);
  const canEdit = doc !== null && !busy;
  const missing = page === 'event' ? SECTION_KEYS.filter(kind => !blocks.some(block => block.kind === kind)) : [];
  const full = blocks.length >= PAGE_SECTION_MAX;

  const select = (id: string) => {
    setSelectedId(id);
    setView('inspector');
    if (window.matchMedia?.('(max-width: 800px)').matches) requestAnimationFrame(() => inspector.current?.focus());
  };
  const insert = (block: PageBlock) => {
    if (full || !canEdit) return;
    const after = index + 1;
    setEdited([...blocks.slice(0, after), block, ...blocks.slice(after)]);
    select(block.id);
    setAdd(false);
    setAnnouncement(`${numeBloc(block)} a fost adăugat.`);
  };
  const replace = (block: PageBlock) => setEdited(blocks.map(item => item.id === block.id ? block : item));
  const move = (delta: number) => {
    if (!selected || !canEdit || index + delta < 0 || index + delta >= blocks.length) return;
    const next = [...blocks];
    next.splice(index, 1);
    next.splice(index + delta, 0, selected);
    setEdited(next);
    setAnnouncement(`${numeBloc(selected)} este acum pe poziția ${index + delta + 1}.`);
  };
  const remove = () => {
    if (!selected) return;
    const next = blocks.filter(block => block.id !== selected.id);
    setEdited(next);
    setSelectedId(next[Math.min(index, next.length - 1)]?.id);
    if (next.length === 0) setView('outline');
    setAnnouncement(`${numeBloc(selected)} a fost eliminat din ciornă.`);
  };

  const persist = async (makePublic: boolean) => {
    if (!doc || !valid || active.current || (makePublic && problem)) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await write(token, page, doc.revision, valid, makePublic);
      setSaved(result);
      setEdited(null);
      setConflict(false);
      setPublish(false);
      showToast({ kind: 'success', msg: makePublic ? 'Pagina a fost publicată.' : 'Ciorna a fost salvată.' });
    } catch (err) {
      if (onAuthError(err)) return;
      const changed = err instanceof Error && err.message.includes('page_conflict');
      setConflict(changed);
      setPublish(false);
      setError(changed ? 'Pagina a fost salvată în altă sesiune. Reîncarcă documentul înainte de a salva.' :
        'Salvarea nu a putut fi confirmată. Modificările sunt încă deschise aici.');
    } finally {
      active.current = false;
      setBusy(false);
    }
  };
  const reload = async () => {
    if (active.current || (dirty && !window.confirm(LEAVE))) return;
    active.current = true;
    setBusy(true);
    try {
      if (!(await reincarca())) { setError('Pagina nu s-a putut reîncărca.'); return; }
      setSaved(null);
      setEdited(null);
      setConflict(false);
      setError('');
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  const ghost = admin['admin-btn-ghost'];
  const accent = adminStyles['admin-btn-accent'];
  return <>
    <div className={styles.toolbar}>
      <div className={styles.status} data-dirty={dirty}>
        <span aria-hidden="true" />
        {dirty ? 'Modificări nesalvate' : doc?.draft && changesToPublish ? 'Ciornă salvată'
          : doc?.published ? 'Publicată' : doc ? 'Aspect implicit' : 'Se încarcă pagina…'}
      </div>
      <div className={styles.actions}>
        <a className={ghost} data-css="admin-btn-ghost" href={SITE_PAGES[page].href} target="_blank" rel="noopener">Deschide site-ul ↗</a>
        <button className={ghost} data-css="admin-btn-ghost" type="button" disabled={!doc} onClick={() => setPreview(true)}>Previzualizează</button>
        <button className={ghost} data-css="admin-btn-ghost" type="button" disabled={!canEdit || !dirty || !valid || conflict}
          onClick={() => void persist(false)}>Salvează ciorna</button>
        <button className={accent} data-css="admin-btn-accent" type="button"
          disabled={!canEdit || !changesToPublish || !!problem || conflict} onClick={() => setPublish(true)}>Publică</button>
      </div>
    </div>
    {(error || eroare) && <div className={styles.notice}>
      <p role="alert">{error || 'Pagina nu s-a putut încărca. Verifică disponibilitatea migrării pentru Pagini.'}</p>
      <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={busy} onClick={() => void reload()}>Reîncarcă pagina</button>
    </div>}
    {doc && problem && <div className={styles.validation}>
      <p role="status">{issue && `Blocul ${invalidBlock + 1} · ${numeBloc(blocks[invalidBlock])}. `}{problem}</p>
      {issue && <button type="button" className={ghost} data-css="admin-btn-ghost" onClick={() => select(blocks[invalidBlock].id)}>Deschide blocul</button>}
    </div>}

    {doc && <>
      <div className={`${styles.segment} ${styles.mobileNav}`} role="group" aria-label="Panourile editorului">
        {(Object.keys(PANOURI) as MobileView[]).map(name => <button type="button" key={name} aria-pressed={view === name}
          onClick={() => setView(name)}>{PANOURI[name]}</button>)}
      </div>
      <div className={styles.workspace} data-view={view}>
        <section className={`${styles.panel} ${styles.outline}`} aria-labelledby="page-outline">
          <header className={styles.panelHeader}><div><h3 id="page-outline">Structură</h3><span>{blocks.length} / {PAGE_SECTION_MAX} blocuri</span></div></header>
          <ol className={styles.list} aria-label="Blocurile paginii">
            {blocks.map(block => <li key={block.id}>
              <button type="button" disabled={busy} className={styles.blockRow} aria-pressed={block.id === selected?.id} onClick={() => select(block.id)}>
                <span className={styles.blockGlyph} aria-hidden="true">{isEditorialBlock(block) ? '▤' : '▦'}</span>
                <span className={styles.rowName}><strong>{numeBloc(block)}</strong>
                  <small>{isEditorialBlock(block) ? EDITORIAL_KINDS[block.kind] : 'Secțiune din ediție'}</small></span>
                {!block.visible && <small className={styles.hiddenLabel}>Ascuns</small>}
              </button>
            </li>)}
          </ol>
          <button type="button" className={styles.add} disabled={!canEdit || full} onClick={() => setAdd(true)}><span aria-hidden="true">+</span> Adaugă bloc</button>
        </section>
        <section className={`${styles.panel} ${styles.canvas}`} aria-labelledby="page-canvas">
          <header className={styles.panelHeader}><div><h3 id="page-canvas">Previzualizare</h3><span>Modificări în timp real</span></div>
            <DeviceSwitch phone={phone} onChange={setPhone} /></header>
          <AdminPagesCanvas page={page} blocks={blocks} phone={phone} selected={selected?.id} onSelect={select} />
        </section>
        <section ref={inspector} tabIndex={-1} className={`${styles.panel} ${styles.inspector}`} aria-label="Setările blocului">
          {selected && <div className={styles.blockActions} role="group" aria-label="Acțiunile blocului">
            <button type="button" aria-label="Mută mai sus" title="Mută mai sus" disabled={!canEdit || index === 0} onClick={() => move(-1)}>↑</button>
            <button type="button" aria-label="Mută mai jos" title="Mută mai jos" disabled={!canEdit || index === blocks.length - 1} onClick={() => move(1)}>↓</button>
            <button type="button" disabled={!canEdit} onClick={() => replace({ ...selected, visible: !selected.visible })}>{selected.visible ? 'Ascunde' : 'Afișează'}</button>
            <button type="button" disabled={!canEdit} onClick={remove}>Elimină</button>
          </div>}
          <PageBlockInspector key={selected?.id} block={selected} systemTitle={selected && !isEditorialBlock(selected) ? numeBloc(selected) : undefined}
            disabled={!canEdit} onChange={replace} />
        </section>
      </div>
    </>}
    <p className={styles.srOnly} aria-live="polite">{announcement}</p>

    {add && <Dialog titlu="Adaugă un bloc" onInchide={() => setAdd(false)} clasa={styles.chooseDialog}>
      <div className={styles.choices}>
        {ADAUGA.map(({ kind, detail }: { kind: EditorialKind; detail: string }) => <button type="button" key={kind}
          onClick={() => insert(newEditorialBlock(kind))}><strong>{EDITORIAL_KINDS[kind]}</strong><span>{detail}</span></button>)}
        {missing.map(kind => <button type="button" key={kind} onClick={() => insert({ id: kind, kind, visible: true })}>
          <strong>{SYSTEM_BLOCK_NAMES[kind]}</strong><span>Conținut din ediția activă</span>
        </button>)}
      </div>
    </Dialog>}
    {preview && <Dialog titlu={`Previzualizare · ${SITE_PAGES[page].title}`} onInchide={() => setPreview(false)} clasa={styles.previewDialog}>
      <div className={styles.previewTools}><DeviceSwitch phone={phone} onChange={setPhone} />
        {selected && isEditorialBlock(selected) && selected.motion !== 'none' && <span>{BLOCK_MOTIONS[selected.motion]}</span>}
        <button type="button" className={ghost} data-css="admin-btn-ghost" onClick={() => setPreview(false)}>Închide</button>
      </div>
      <AdminPagesCanvas page={page} blocks={blocks} phone={phone} />
    </Dialog>}
    {publish && <Dialog titlu="Publică pagina?" rol="alertdialog" onInchide={() => { if (!active.current) setPublish(false); }}>
      <p>Vizitatorii vor vedea noua compoziție când este afișată pagina „{SITE_PAGES[page].title}”.</p>
      <div className={styles.confirm}>
        <button type="button" className={ghost} data-css="admin-btn-ghost" disabled={busy} onClick={() => setPublish(false)}>Înapoi</button>
        <button type="button" className={accent} data-css="admin-btn-accent" disabled={busy}
          onClick={() => void persist(true)}>{busy ? 'Se publică…' : 'Confirmă publicarea'}</button>
      </div>
    </Dialog>}
  </>;
}
