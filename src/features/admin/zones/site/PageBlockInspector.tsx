import { useId, type ReactNode } from 'react';
import {
  ABOUT_STORY,
  BANNER_VARIANTS,
  BLOCK_MOTIONS,
  BLOCK_TONES,
  EDITORIAL_KINDS,
  isEditorialBlock,
  PAGE_IMAGES,
  PAGE_TEXT_LIMITS,
  validPageHref,
  type EditorialBlock,
  type AboutStoryBlock,
  type PageBlock,
} from '../../../../shared/content/sitePages';
import admin from '../../components/AdminStyles.module.css';
import styles from './PageBlockInspector.module.css';

type Props = {
  block: PageBlock | undefined;
  systemTitle?: string;
  online?: boolean;
  disabled: boolean;
  onChange: (block: EditorialBlock | AboutStoryBlock) => void;
};

type Choice<Value extends string> = { value: Value; label: string; sample: ReactNode };

const keys = <T extends object>(value: T) => Object.keys(value) as (keyof T & string)[];

const bannerChoices = keys(BANNER_VARIANTS).map(value => ({
  value, label: BANNER_VARIANTS[value],
  sample: <span className={styles.formatSample} data-variant={value} />,
}));

const toneChoices = keys(BLOCK_TONES).map(value => ({
  value, label: BLOCK_TONES[value],
  sample: <span className={styles.toneSample} data-tone={value} />,
}));

const imageChoices = [
  ...keys(PAGE_IMAGES).map(value => ({
    value, label: PAGE_IMAGES[value].title,
    sample: <img className={styles.imageSample} src={PAGE_IMAGES[value].src} alt="" loading="lazy" decoding="async" />,
  })),
  { value: 'none' as const, label: 'Fără imagine', sample: <span className={styles.noImage}>—</span> },
];

function GraphicChoices<Value extends string>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: Choice<Value>[];
  onChange: (value: Value) => void;
}) {
  const name = useId();

  return (
    <fieldset className={styles.choices}>
      <legend>{label}</legend>
      <div className={styles.optionGrid}>
        {options.map(option => (
          <label key={option.value} className={styles.option}>
            <input type="radio" name={name} value={option.value} checked={value === option.value}
              onChange={() => onChange(option.value)} />
            <span className={styles.sample} aria-hidden="true">{option.sample}</span>
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const limitText = (value: string, field: keyof typeof PAGE_TEXT_LIMITS) =>
  Array.from(value).slice(0, PAGE_TEXT_LIMITS[field]).join('');

export function PageBlockInspector({ block, systemTitle, online, disabled, onChange }: Props) {
  const headingId = useId();
  const linkId = useId();
  const editorial = block && isEditorialBlock(block) ? block : undefined;
  const linkValid = validPageHref(editorial?.href.trim() ?? '');

  if (online) {
    return <section className={styles.inspector} aria-labelledby={headingId}>
      <header className={styles.header}><h2 id={headingId}>Detaliile programului</h2></header>
      {editorial ? <fieldset className={styles.fields} aria-label="Datele programului" disabled={disabled}>
        <label className={admin['admin-config-camp']}>
          Numele programului
          <input value={editorial.title} aria-required={editorial.visible || undefined}
            onChange={event => onChange({ ...editorial, title: limitText(event.target.value, 'title') })} />
        </label>
        <label className={admin['admin-config-camp']}>
          Descriere
          <textarea value={editorial.body} rows={4}
            onChange={event => onChange({ ...editorial, body: limitText(event.target.value, 'body') })} />
        </label>
        <label className={admin['admin-config-camp']}>
          Preț afișat
          <input value={editorial.eyebrow} placeholder="450 MDL" aria-required={editorial.visible || undefined}
            onChange={event => onChange({ ...editorial, eyebrow: limitText(event.target.value, 'eyebrow') })} />
        </label>
        <label className={admin['admin-config-camp']}>
          Link de plată
          <input value={editorial.href} inputMode="url" autoComplete="off" placeholder="https://"
            aria-required={editorial.visible || undefined}
            onChange={event => onChange({ ...editorial, href: limitText(event.target.value, 'href') })} />
        </label>
      </fieldset> : <p className={styles.hint}>Adaugă un program ca să pregătești vitrina.</p>}
    </section>;
  }

  return (
    <section className={styles.inspector} aria-labelledby={headingId}>
      <header className={styles.header}>
        <h2 id={headingId}>Setări bloc</h2>
        {block && <p>{editorial ? EDITORIAL_KINDS[editorial.kind] : systemTitle ?? 'Secțiune de sistem'}</p>}
      </header>

      {editorial ? (
        <fieldset className={styles.fields} aria-label="Conținut și aspect" disabled={disabled}>
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            <span>Supratitlu <span className={styles.optional}>(opțional)</span></span>
            <input value={editorial.eyebrow}
              onChange={event => onChange({ ...editorial, eyebrow: limitText(event.target.value, 'eyebrow') })} />
          </label>
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            Titlu
            <input value={editorial.title} aria-required={editorial.visible || undefined}
              onChange={event => onChange({ ...editorial, title: limitText(event.target.value, 'title') })} />
          </label>
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            <span>Text <span className={styles.optional}>(opțional)</span></span>
            <textarea value={editorial.body} rows={3}
              onChange={event => onChange({ ...editorial, body: limitText(event.target.value, 'body') })} />
          </label>

          <fieldset className={styles.action}>
            <legend>Buton <span className={styles.optional}>(opțional)</span></legend>
            <label className={admin['admin-config-camp']} data-css="admin-config-camp">
              Textul butonului
              <input value={editorial.label}
                onChange={event => onChange({ ...editorial, label: limitText(event.target.value, 'label') })} />
            </label>
            <label className={admin['admin-config-camp']} data-css="admin-config-camp">
              Linkul butonului
              <input value={editorial.href} inputMode="url" autoComplete="off" placeholder="/antrenament"
                aria-invalid={linkValid ? undefined : true} aria-describedby={linkId}
                onChange={event => onChange({ ...editorial, href: limitText(event.target.value, 'href') })} />
            </label>
            <span id={linkId} className={linkValid ? admin['admin-config-ajutor'] : styles.error}>
              {linkValid ? 'Folosește o cale din site sau un link HTTPS.' : 'Introdu o cale din site, de exemplu /antrenament, sau un link HTTPS valid.'}
            </span>
          </fieldset>

          {editorial.kind === 'banner' && (
            <GraphicChoices label="Tip banner" value={editorial.variant} options={bannerChoices}
              onChange={variant => onChange({ ...editorial, variant })} />
          )}
          {(editorial.kind === 'story' || (editorial.kind === 'banner' && editorial.variant !== 'strip')) && (
            <GraphicChoices label="Imagine" value={editorial.image ?? 'none'} options={imageChoices}
              onChange={image => onChange({ ...editorial, image: image === 'none' ? null : image })} />
          )}
          <GraphicChoices label="Culoare" value={editorial.tone} options={toneChoices}
            onChange={tone => onChange({ ...editorial, tone })} />
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            Animație la derulare
            <select value={editorial.motion}
              onChange={event => onChange({ ...editorial, motion: event.target.value as EditorialBlock['motion'] })}>
              {keys(BLOCK_MOTIONS).map(motion => <option key={motion} value={motion}>{BLOCK_MOTIONS[motion]}</option>)}
            </select>
          </label>
        </fieldset>
      ) : block?.kind === 'about-story' ? (
        <fieldset className={styles.fields} aria-label="Povestea grupului" disabled={disabled}>
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            Titlu
            <input value={block.title ?? ABOUT_STORY.title} placeholder={ABOUT_STORY.title}
              onChange={event => onChange({ ...block, title: limitText(event.target.value, 'title') })} />
          </label>
          <label className={admin['admin-config-camp']} data-css="admin-config-camp">
            Text
            <textarea value={block.body ?? ABOUT_STORY.body} placeholder={ABOUT_STORY.body} rows={5}
              onChange={event => onChange({ ...block, body: limitText(event.target.value, 'body') })} />
          </label>
        </fieldset>
      ) : (
        <p className={styles.hint}>{block
          ? 'Poți schimba poziția și vizibilitatea din lista de blocuri. Datele programului se editează în zona Antrenament.'
          : 'Selectează un bloc pentru a-i edita conținutul.'}</p>
      )}
    </section>
  );
}
