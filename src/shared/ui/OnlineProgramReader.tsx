import { useEffect, useId, useState } from 'react';
import { validProgramDate, type OnlineProgram } from '../content/onlineProgram';
import styles from './OnlineProgramReader.module.css';

const DAY_MS = 86_400_000;
const weekdays = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'];
const dayFormat = new Intl.DateTimeFormat('ro-MD', {
  day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC',
});
const todayFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Chisinau',
});
const prefix = 'runlift-online-program';
const fromIso = (date: string) => Date.parse(`${date}T00:00:00Z`);
const rpeChartReference = /^\s*RPE\s+Chart\s*:\s*https?:\/\/\S+\s*$/i;

function workoutParagraphs(text: string): string[] {
  const instructions = text.split(/\r?\n/)
    .filter(line => !rpeChartReference.test(line))
    .join('\n')
    .trim();
  return instructions ? instructions.split(/\n(?:[^\S\n]*\n)+/) : [];
}

function readStorage(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

type Result = { done: boolean; note: string; effort: string; session: string };

function readResult(key: string, session: string): Result {
  try {
    const data = JSON.parse(readStorage(key) ?? 'null') as Partial<Result> | null;
    if (data?.session === session && typeof data.done === 'boolean' && typeof data.note === 'string'
      && typeof data.effort === 'string' && /^[1-5]?$/.test(data.effort)) {
      return { session, done: data.done, note: data.note.slice(0, 1000), effort: data.effort };
    }
  } catch { /* O valoare locală veche sau incompletă nu reprezintă un rezultat. */ }
  return { session, done: false, note: '', effort: '' };
}

function TrainingLog({ storageKey, session }: { storageKey: string; session: string }) {
  const [result, setResult] = useState(() => readResult(storageKey, session));
  const [message, setMessage] = useState('');
  const heading = useId();
  const save = () => {
    setMessage(writeStorage(storageKey, JSON.stringify(result))
      ? 'Jurnal salvat în acest browser.'
      : 'Browserul nu permite salvarea jurnalului.');
  };
  return <section className={styles.log} aria-labelledby={heading}>
    <h3 id={heading}>Jurnalul zilei</h3>
    <label className={styles.done}>
      <input type="checkbox" checked={result.done}
        onChange={event => { setResult({ ...result, done: event.target.checked }); setMessage(''); }} />
      Am terminat antrenamentul
    </label>
    <label>Rezultat sau observații
      <textarea rows={3} maxLength={1000} value={result.note}
        onChange={event => { setResult({ ...result, note: event.target.value }); setMessage(''); }} />
    </label>
    <label>Efort perceput
      <select value={result.effort}
        onChange={event => { setResult({ ...result, effort: event.target.value }); setMessage(''); }}>
        <option value="">Alege intensitatea</option>
        <option value="1">1 · Ușor</option>
        <option value="2">2</option>
        <option value="3">3 · Moderat</option>
        <option value="4">4</option>
        <option value="5">5 · Foarte greu</option>
      </select>
    </label>
    <button className={styles.primary} type="button" onClick={save}>Salvează jurnalul</button>
    {message && <p role="status">{message}</p>}
  </section>;
}

export function OnlineProgramReader({ program, preview = false }: { program: OnlineProgram; preview?: boolean }) {
  const titleId = useId();
  const today = todayFormat.format(new Date());
  const [start, setStart] = useState(() => {
    if (preview) return program.sourceStart || today;
    const prior = readStorage(`${prefix}:start`);
    return prior && validProgramDate(prior) ? prior : today;
  });
  useEffect(() => {
    if (preview) return;
    const prior = readStorage(`${prefix}:start`);
    if (!prior || !validProgramDate(prior)) writeStorage(`${prefix}:start`, start);
  }, [preview, start]);
  const lastIndex = program.weeks.length * 7 - 1;
  const relative = (fromIso(today) - fromIso(start)) / DAY_MS;
  const [selected, setSelected] = useState<number | null>(preview ? 0 : null);
  const [startMessage, setStartMessage] = useState('');
  const active = Math.max(0, Math.min(lastIndex, selected ?? relative));
  const weekIndex = Math.floor(active / 7);
  const dayIndex = active % 7;
  const week = program.weeks[weekIndex];
  const day = week.days[dayIndex];
  const session = JSON.stringify(day);
  const storageKey = `${prefix}:log:${start}:${active}`;
  const activeDate = new Date(fromIso(start) + active * DAY_MS);

  const changeStart = (value: string) => {
    if (!validProgramDate(value)) return;
    setStart(value);
    setSelected(null);
    if (!preview) {
      setStartMessage(writeStorage(`${prefix}:start`, value) ? '' : 'Data de start rămâne salvată doar cât timp această pagină este deschisă.');
    }
  };

  return <section className={styles.reader} aria-labelledby={titleId}>
    <header className={styles.hero}>
      <div>
        <p className={styles.eyebrow}>RUN + LIFT / ANTRENAMENTE ONLINE</p>
        <hgroup>
          <h2 id={titleId}>{program.title}</h2>
          {program.source && <p>{program.source}</p>}
        </hgroup>
      </div>
      <label>Prima zi a programului
        <input type="date" value={start} onChange={event => changeStart(event.target.value)} />
      </label>
    </header>
    {startMessage && <p role="status">{startMessage}</p>}

    <div className={styles.calendar}>
      <div className={styles.week}>
        <label>Săptămâna
          <select value={weekIndex} onChange={event => setSelected(Number(event.target.value) * 7)}>
            {program.weeks.map((entry, index) => (
              <option key={index} value={index}>{index + 1} / {program.weeks.length}{entry.title ? ` · ${entry.title}` : ''}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setSelected(null)}>Mergi la azi</button>
      </div>
      <div className={styles.days} role="group" aria-label="Zilele săptămânii">
        {week.days.map(({ status }, index) => {
          const date = new Date(fromIso(start) + (weekIndex * 7 + index) * DAY_MS);
          const weekday = weekdays[(date.getUTCDay() + 6) % 7];
          const label = status === 'training' ? 'antrenament' : status === 'rest' ? 'odihnă' : 'neverificat';
          return <button key={index} type="button" data-status={status}
            aria-pressed={dayIndex === index} aria-label={`Ziua ${index + 1}, ${weekday}, ${label}`}
            onClick={() => setSelected(weekIndex * 7 + index)}>
            <small>{weekday}</small><strong>{date.getUTCDate()}</strong>
          </button>;
        })}
      </div>
      {selected === null && (relative < 0 || relative > lastIndex) && (
        <p role="status">{relative < 0 ? 'Programul începe la data aleasă.' : 'Data de azi este după finalul programului.'}</p>
      )}
    </div>

    <div className={styles.session}>
      <div>
        <header className={styles.sessionHeading}>
          <p className={styles.eyebrow}>Săptămâna {weekIndex + 1} · Ziua {dayIndex + 1}</p>
          <h3>{day.title || (day.status === 'rest' ? 'Zi de odihnă' : 'Zi neverificată')}</h3>
          <time dateTime={activeDate.toISOString().slice(0, 10)}>{dayFormat.format(activeDate)}</time>
        </header>
        <div className={styles.blocks}>
          {day.blocks.map((block, index) => (
            <details key={`${active}:${index}`} open className={styles.block}>
              <summary>{block.title || `Blocul ${index + 1}`}</summary>
              <div className={styles.instructions}>
                {workoutParagraphs(block.text).map((paragraph, paragraphIndex) => (
                  <p key={paragraphIndex}>{paragraph}</p>
                ))}
              </div>
              {block.videos.length > 0 && <div className={styles.videos}>
                {block.videos.map((video, videoIndex) =>
                  <a key={`${video}:${videoIndex}`} href={`https://www.youtube.com/watch?v=${video}`}
                    rel="noopener noreferrer" target="_blank">Demonstrație {videoIndex + 1} ↗</a>
                )}
              </div>}
            </details>
          ))}
        </div>
      </div>
      {!preview && day.status === 'training' && <TrainingLog key={`${storageKey}:${session}`} storageKey={storageKey} session={session} />}
    </div>
  </section>;
}
