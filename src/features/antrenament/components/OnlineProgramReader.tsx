import type { WorkoutResult } from '../../../shared/lib/member';
import { useEffect, useId, useState } from 'react';
import { useNow } from '../../../shared/lib/useNow';
import { parseProgramDate, programWeekdayIndex, programWeekdays, validProgramDate, type OnlineProgram } from '../data/onlineProgram';
import { ProgramStartPicker, ProgramWeekPicker } from './OnlineProgramPickers';
import { WorkoutBlock } from './WorkoutBlock';
import styles from './OnlineProgramReader.module.css';

const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat('ro-MD', {
  day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC',
});
const todayFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Chisinau',
});
const prefix = 'runlift-online-program';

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

type Journal = {
  start: string;
  entries: Record<number, WorkoutResult>;
  save: (day: number, result: WorkoutResult) => Promise<void>;
  changeStart: (value: string) => Promise<void>;
};

function TrainingLog({ storageKey, session, day, journal }: {
  storageKey: string; session: string; day: number; journal?: Journal;
}) {
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<WorkoutResult>(() => journal
    ? journal.entries[day] ?? {done:false,note:'',effort:''}
    : readResult(storageKey, session));
  const [message, setMessage] = useState('');
  const heading = useId();
  const save = async () => {
    if (journal) {
      setSaving(true);
      setMessage('');
      try {
        await journal.save(day, result);
        setMessage('Jurnal salvat în cont.');
      } catch { setMessage('Salvarea nu a reușit. Verifică accesul și reîncearcă.'); }
      finally { setSaving(false); }
      return;
    }
    setMessage(writeStorage(storageKey, JSON.stringify(result))
      ? 'Jurnal salvat în acest browser.'
      : 'Browserul nu permite salvarea jurnalului.');
  };
  return <section className={styles.log} aria-labelledby={heading}>
    <h3 id={heading}>Jurnalul zilei</h3>
    <label className={styles.done}>
      <input disabled={saving} type="checkbox" checked={result.done}
        onChange={event => { setResult({ ...result, done: event.target.checked }); setMessage(''); }} />
      Am terminat antrenamentul
    </label>
    <label>Rezultat sau observații
      <textarea disabled={saving} rows={3} maxLength={1000} value={result.note}
        onChange={event => { setResult({ ...result, note: event.target.value }); setMessage(''); }} />
    </label>
    <label>Efort perceput
      <select disabled={saving} value={result.effort}
        onChange={event => { setResult({ ...result, effort: event.target.value }); setMessage(''); }}>
        <option value="">Alege intensitatea</option>
        <option value="1">1 · Ușor</option>
        <option value="2">2</option>
        <option value="3">3 · Moderat</option>
        <option value="4">4</option>
        <option value="5">5 · Foarte greu</option>
      </select>
    </label>
    <button className={styles.primary} type="button" disabled={saving} onClick={save}>Salvează jurnalul</button>
    {message && <p role="status">{message}</p>}
  </section>;
}

export function OnlineProgramReader({ program, preview = false, journal }: { program: OnlineProgram; journal?: Journal; preview?: boolean }) {
  const titleId = useId();
  const today = todayFormat.format(useNow(60_000));
  const [start, setStart] = useState(() => {
    if (journal) return journal.start;
    if (preview) return program.sourceStart || today;
    const prior = readStorage(`${prefix}:start`);
    return prior && validProgramDate(prior) ? prior : today;
  });
  useEffect(() => {
    if (preview || journal) return;
    const prior = readStorage(`${prefix}:start`);
    if (!prior || !validProgramDate(prior)) writeStorage(`${prefix}:start`, start);
  }, [preview, start, journal]);
  const lastIndex = program.weeks.length * 7 - 1;
  const startTime = parseProgramDate(start).getTime();
  const relative = (parseProgramDate(today).getTime() - startTime) / DAY_MS;
  const [selected, setSelected] = useState<number | null>(preview ? 0 : null);
  const [startMessage, setStartMessage] = useState('');
  const active = Math.max(0, Math.min(lastIndex, selected ?? relative));
  const weekIndex = Math.floor(active / 7);
  const dayIndex = active % 7;
  const week = program.weeks[weekIndex];
  const day = week.days[dayIndex];
  const session = JSON.stringify(day);
  const storageKey = `${prefix}:log:${start}:${active}`;
  const activeDate = new Date(startTime + active * DAY_MS);

  const changeStart = async (value: string) => {
    if (!validProgramDate(value)) return;
    if (journal) {
      if (startMessage === 'Se salvează…') return;
      setStartMessage('Se salvează…');
      try {
        await journal.changeStart(value);
        setStartMessage('');
      } catch {
        setStartMessage('Data nu a fost salvată. Încearcă din nou.');
        return;
      }
    }
    setStart(value);
    setSelected(null);
    if (!preview && !journal) {
      setStartMessage(writeStorage(`${prefix}:start`, value) ? '' : 'Data de start rămâne salvată doar cât timp această pagină este deschisă.');
    }
  };

  return <section className={styles.reader} aria-labelledby={titleId}>
    <header className={styles.hero}>
      <div>
        <p className={styles.eyebrow}>RUN + LIFT / ANTRENAMENTE ONLINE</p>
        <h2 id={titleId}>{program.title}</h2>
      </div>
      <ProgramStartPicker value={start} today={today} onChange={changeStart} />
    </header>
    {startMessage && <p role="status">{startMessage}</p>}

    <div className={styles.calendar}>
      <div className={styles.week}>
        <ProgramWeekPicker weeks={program.weeks} selected={weekIndex} onChange={index => setSelected(index * 7)} />
        <button type="button" onClick={() => setSelected(null)}>Mergi la azi</button>
      </div>
      <div className={styles.days} role="group" aria-label="Zilele săptămânii">
        {week.days.map(({ status }, index) => {
          const date = new Date(startTime + (weekIndex * 7 + index) * DAY_MS);
          const weekday = programWeekdays[programWeekdayIndex(date)];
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
            <WorkoutBlock key={`${active}:${index}`} block={block} index={index} />
          ))}
        </div>
      </div>
      {!preview && day.status === 'training' && <TrainingLog journal={journal} day={active} key={`${storageKey}:${session}`} storageKey={storageKey} session={session} />}
    </div>
  </section>;
}
