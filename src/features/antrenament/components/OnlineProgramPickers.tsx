import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { parseProgramDate, programWeekdayIndex, programWeekdays, validProgramDate, type OnlineProgram } from '../data/onlineProgram';
import { Icon } from '../../../shared/ui/Icon';
import { Suprapunere } from '../../../shared/ui/Suprapunere';
import styles from './OnlineProgramReader.module.css';

const calendarDay = new Intl.DateTimeFormat('ro-MD', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
const calendarMonth = new Intl.DateTimeFormat('ro-MD', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
});
const isoDate = (date: Date) => date.toISOString().split('T')[0];
const inRange = (date: Date) => date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999;

function shiftDay(date: Date, amount: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

function shiftMonth(date: Date, amount: number) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + amount, 1);
  return next;
}

const arrowDays: Record<string, number | undefined> = {
  ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
};
const arrowWeeks: Record<string, number | undefined> = {
  ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2,
};

function StartCalendar({ value, today, onChoose, onClose }: {
  value: string;
  today: string;
  onChoose: (value: string) => void;
  onClose: () => void;
}) {
  const [cursor, setCursor] = useState(value);
  const [manual, setManual] = useState(value);
  const manualValid = validProgramDate(manual);
  const moveFocus = useRef(false);
  const focusCursor = useCallback((button: HTMLButtonElement | null) => {
    if (button && moveFocus.current) {
      moveFocus.current = false;
      button.focus();
    }
  }, []);
  const date = parseProgramDate(cursor);
  const month = shiftMonth(date, 0);
  const previous = shiftMonth(date, -1);
  const following = shiftMonth(date, 1);
  const daysInMonth = shiftDay(following, -1).getUTCDate();
  const offset = programWeekdayIndex(month);
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day >= 1 && day <= daysInMonth ? shiftDay(month, day - 1) : null;
  });

  const onDateKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const amount = arrowDays[event.key];
    if (amount === undefined) return;
    event.preventDefault();
    const next = shiftDay(date, amount);
    if (!inRange(next)) return;
    moveFocus.current = true;
    setCursor(isoDate(next));
  };

  return <>
    <div className={styles.monthNav}>
      <button type="button" aria-label="Luna anterioară" disabled={!inRange(previous)}
        onClick={() => setCursor(isoDate(previous))}><Icon nume="stanga" marime={18} /></button>
      <strong aria-live="polite">{calendarMonth.format(month)}</strong>
      <button type="button" aria-label="Luna următoare" disabled={!inRange(following)}
        onClick={() => setCursor(isoDate(following))}><Icon nume="dreapta" marime={18} /></button>
    </div>
    <div className={styles.monthGrid} role="group" aria-label="Zilele lunii" onKeyDown={onDateKey}>
      {programWeekdays.map(day => <span key={day} className={styles.weekday} aria-hidden="true">{day}</span>)}
      {cells.map((cell, index) => {
        if (!cell) return <span key={index} aria-hidden="true" />;
        const iso = isoDate(cell);
        return <button key={iso} ref={iso === cursor ? focusCursor : undefined}
          data-focus-initial={iso === cursor ? true : undefined} tabIndex={iso === cursor ? 0 : -1}
          type="button" aria-label={calendarDay.format(cell)} aria-pressed={iso === value}
          aria-current={iso === today ? 'date' : undefined} onClick={() => onChoose(iso)}>
          {cell.getUTCDate()}
        </button>;
      })}
    </div>
    <div className={styles.dateActions}>
      <button type="button" onClick={() => onChoose(today)}>Alege azi</button>
      <button type="button" onClick={onClose}>Închide</button>
    </div>
    <details className={styles.manualDate}>
      <summary tabIndex={0}>Introdu data manual</summary>
      <div className={styles.manualFields}>
        <label>Data de start
          <input type="date" value={manual} min="0001-01-01" max="9999-12-31"
            onChange={event => setManual(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && manualValid) {
                event.preventDefault();
                onChoose(manual);
              }
            }} />
        </label>
        <button type="button" disabled={!manualValid} onClick={() => onChoose(manual)}>Aplică</button>
      </div>
    </details>
  </>;
}

export function ProgramStartPicker({ value, today, onChange }: {
  value: string;
  today: string;
  onChange: (value: string) => void;
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const close = () => setTrigger(null);
  const choose = (date: string) => {
    if (date !== value) onChange(date);
    close();
  };

  return <>
    <button type="button" className={styles.pickerTrigger} aria-haspopup="dialog"
      aria-expanded={trigger !== null} onClick={event => setTrigger(event.currentTarget)}>
      <span className={styles.pickerIcon}><Icon nume="calendar" /></span>
      <span className={styles.pickerText}>
        <small>Prima zi a programului</small>
        <strong>{calendarDay.format(parseProgramDate(value))}</strong>
      </span>
      <Icon nume="jos" marime={16} />
    </button>
    {trigger && <Suprapunere tip="dialog" titlu="Alege data de start" ancora={trigger}
      clasa={styles.picker} clasaFundal={styles.pickerBackdrop} onInchide={close}>
      <StartCalendar value={value} today={today} onChoose={choose} onClose={close} />
    </Suprapunere>}
  </>;
}

export function ProgramWeekPicker({ weeks, selected, onChange }: {
  weeks: OnlineProgram['weeks'];
  selected: number;
  onChange: (week: number) => void;
}) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const optionGrid = useRef<HTMLDivElement>(null);
  const close = () => setTrigger(null);
  useLayoutEffect(() => {
    if (!trigger) return;
    const grid = optionGrid.current;
    const chosen = grid?.querySelectorAll('button')[selected];
    if (!grid || !chosen) return;
    const below = chosen.getBoundingClientRect().bottom - grid.getBoundingClientRect().bottom;
    if (below > 0) grid.scrollTop += below + 6;
  }, [trigger, selected]);

  const onWeekKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const offset = arrowWeeks[event.key];
    if (offset === undefined || !optionGrid.current) return;
    const options = [...optionGrid.current.querySelectorAll('button')];
    const index = options.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    options[Math.max(0, Math.min(options.length - 1, index + offset))].focus();
  };

  return <>
    <button type="button" className={styles.pickerTrigger} aria-haspopup="dialog"
      aria-expanded={trigger !== null} onClick={event => setTrigger(event.currentTarget)}>
      <span className={styles.pickerIcon}><Icon nume="antrenamente" /></span>
      <span className={styles.pickerText}>
        <small>Săptămâna</small>
        <strong>{selected + 1} <span>din {weeks.length}</span></strong>
        {weeks[selected].title && <small>{weeks[selected].title}</small>}
      </span>
      <Icon nume="jos" marime={16} />
    </button>
    {trigger && <Suprapunere tip="popover" titlu="Alege săptămâna" ancora={trigger}
      clasa={styles.picker} clasaFundal={styles.pickerBackdrop} onInchide={close} onTasta={onWeekKey}>
      <div className={styles.weekPickerHeading} aria-hidden="true">Alege săptămâna</div>
      <div ref={optionGrid} className={styles.weekOptions}>
        {weeks.map(({ title }, index) => <button key={index} type="button"
          data-focus-initial={index === selected ? true : undefined}
          aria-current={index === selected ? 'true' : undefined}
          onClick={() => {
            if (index !== selected) onChange(index);
            close();
          }}>
          <span>Săptămâna {index + 1}{title && <small>{title}</small>}</span>
          {index === selected && <Icon nume="bifa" marime={16} />}
        </button>)}
      </div>
    </Suprapunere>}
  </>;
}
