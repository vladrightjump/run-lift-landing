import { useEffect, useState, type FormEvent } from 'react';
import { defaultCrop, GROUP_LIMITS, groupFields, groupPhotos, type GroupSettings, type PhotoCrop } from '../../../../shared/content/groupHome';
import { validPageHref } from '../../../../shared/content/sitePages';
import { loadGroupHomeSettings } from '../../../../shared/lib/groupHomeSettings';
import { GroupPhoto } from '../../../../shared/ui/GroupPhoto';
import { useSesiuneAdmin } from '../../data/adminSession';
import { useAdminMutation } from '../../data/useAdminMutation';
import { useAdminResource } from '../../data/useAdminResource';
import admin from '../../components/AdminStyles.module.css';
import { GroupPhotoPicker } from './GroupPhotoPicker';
import { saveGroupHomeSettings } from './sitePagesApi';
import { Button } from '../../../../shared/ui/Button';
import styles from './GroupHomeEditor.module.css';

const labels = {
  heading: 'Titlul peste video', intro: 'Descriere', story: 'Povestea noastră', approach: 'Cum ne antrenăm',
  visit: 'Prima vizită', programUrl: 'Link pentru „Program online”', schedule: 'Program recurent afișat',
} as const;
const shortFields = ['heading', 'programUrl', 'schedule'];
const ranges: { key: keyof PhotoCrop; label: string; min: number; max: number }[] = [
  { key: 'x', label: 'Stânga–dreapta', min: 0, max: 100 },
  { key: 'y', label: 'Sus–jos', min: 0, max: 100 },
  { key: 'zoom', label: 'Zoom', min: 100, max: 200 },
];
const load = (_token: string, signal: AbortSignal) => loadGroupHomeSettings(signal);

export function GroupHomeEditor({ register }: { register: (guard: (() => boolean) | null) => void }) {
  const { token, showToast, onAuthError } = useSesiuneAdmin();
  const { date, eroare, reincarca } = useAdminResource(load, null, { queryKey: ['site', 'group-home'] });
  const persist = useAdminMutation(saveGroupHomeSettings);
  const [saved, setSaved] = useState<typeof date>(null);
  const [draft, setDraft] = useState<GroupSettings | null>(null);
  const [slug, setSlug] = useState(groupPhotos[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const doc = saved ?? date;
  const settings = draft ?? doc?.settings;
  const photo = groupPhotos.find(item => item.id === slug) ?? groupPhotos[0];
  const crop = settings?.crops[photo.id] ?? defaultCrop(photo.fit);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(doc?.settings);
  useEffect(() => {
    register(() => !busy && (!dirty || window.confirm('Ai modificări nesalvate. Vrei să părăsești pagina?')));
    return () => register(null);
  }, [busy, dirty, register]);

  if (!settings || !doc) return eroare ? <div role="alert">Setările nu s-au putut încărca. <button onClick={() => void reincarca()}>Reîncarcă</button></div>
    : <p role="status">Se încarcă setările…</p>;

  const hidden = settings.hiddenPhotos.includes(photo.id);
  const togglePhoto = () => {
    const selected = new Set(settings.hiddenPhotos);
    if (hidden) selected.delete(photo.id);
    else selected.add(photo.id);
    setDraft({ ...settings, hiddenPhotos: groupPhotos.map(item => item.id).filter(id => selected.has(id)) });
  };
  const updateCrop = (next: PhotoCrop) => setDraft({ ...settings, crops: { ...settings.crops, [photo.id]: next } });
  const validUrl = validPageHref(settings.programUrl.trim());
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!doc || !settings || busy || !validUrl || !settings.heading.trim()) return;
    setError('');
    setBusy(true);
    try {
      setSaved(await persist(token, doc.revision, { ...settings, programUrl: settings.programUrl.trim() }));
      setDraft(null);
      showToast({ kind: 'success', msg: 'Setările paginii au fost publicate.' });
    } catch (failure) {
      if (!onAuthError(failure)) setError(failure instanceof Error && failure.message.includes('group_settings_conflict')
        ? 'Setările au fost modificate în altă sesiune. Reîncarcă înainte de a le salva din nou.' : 'Setările nu s-au putut salva.');
    } finally { setBusy(false); }
  }

  return <form className={styles.editor} onSubmit={save}>
    <p>Aceste setări se aplică aspectului standard al paginii. Dacă publici o structură personalizată în „Acasă · Grup”, se afișează acea structură.</p>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={busy} className={styles.fields}>
      <legend>Conținutul paginii</legend>
      {groupFields.map(key => <label key={key} className={admin['admin-config-camp']}>
        {labels[key]}
        {shortFields.includes(key)
          ? <input value={settings[key]} maxLength={GROUP_LIMITS[key]} required={key === 'heading'}
            aria-invalid={key === 'programUrl' && !validUrl || undefined} onChange={event => setDraft({ ...settings, [key]: event.target.value })} />
          : <textarea rows={3} value={settings[key]} maxLength={GROUP_LIMITS[key]}
            onChange={event => setDraft({ ...settings, [key]: event.target.value })} />}
      </label>)}
      <p>Data, ora și locul următorului antrenament pentru prima vizită se sincronizează din bot.</p>
    </fieldset>
    <fieldset disabled={busy} className={styles.fields}>
      <legend>Încadrarea fotografiilor</legend>
      <label className={admin['admin-config-camp']}>Fotografie din carusel
        <select value={slug} onChange={event => setSlug(event.target.value)}>
          {groupPhotos.map(item => <option value={item.id} key={item.id}>
            {item.title}{settings.hiddenPhotos.includes(item.id) && ' (scoasă)'}
          </option>)}
        </select>
      </label>
      <GroupPhotoPicker selected={slug} onSelect={setSlug} crops={settings.crops} hiddenPhotos={settings.hiddenPhotos} />
      <div className={styles.previews}>
        <figure><div><GroupPhoto id={photo.id} alt={photo.alt} crop={crop} eager /></div><figcaption>Desktop</figcaption></figure>
        <figure><div><GroupPhoto id={photo.id} alt={photo.alt} crop={crop} eager /></div><figcaption>Mobil</figcaption></figure>
      </div>
      {ranges.map(({ key, label, min, max }) => <label key={key} className={styles.range}>
        {label} <input type="range" min={min} max={max} value={crop[key]} onChange={event => updateCrop({ ...crop, [key]: Number(event.target.value) })} />
      </label>)}
      <div className={styles.actions}>
        <button type="button" onClick={() => updateCrop({ ...crop, x: 50, y: 50 })}>Centrează</button>
        <button type="button" onClick={() => updateCrop(defaultCrop(photo.fit))}>Încadrarea inițială</button>
        <button type="button" onClick={togglePhoto}>{hidden ? 'Readu în carusel' : 'Scoate din carusel'}</button>
      </div>
    </fieldset>
    <div className={styles.actions}>
      <Button compact type="submit" disabled={busy || !dirty || !validUrl || !settings.heading.trim()}>Salvează și publică</Button>
      <a href="/?preview=group" target="_blank" rel="noreferrer">Vezi pagina grupului</a>
    </div>
  </form>;
}
