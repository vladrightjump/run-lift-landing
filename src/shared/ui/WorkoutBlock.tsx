import type { OnlineProgramDay } from '../content/onlineProgram';
import { Icon } from './Icon';
import styles from './OnlineProgramReader.module.css';

const rpeChartReference = /^RPE\s+Chart\s*:\s*https?:\/\/\S+$/i;
const sectionLabel = /^(?:(?:odd|even)(?: sets?)?|scoring|videos|standards|for time|(?:mobility )?flow|minute \d+|set \d+)\s*[:–-]?$/i;
const stepLine = /^(?:[-–]\s*)?(?:\d|rest\b|pauz[ăa](?=\s|:|$)|run\b|walk\b|row\b|ski\b|efort\b)/i;
const coachNote = /^\**\s*(?:your (?:choice in style|goal)\b|ideally\b|choose a load\b|this should (?:not be to failure|be a heavier loading)\b|the goal is\b)/i;
const intensityLine = /^((?:perform (?:at a|reps @)|efort)\s+(\d+(?:\.\d+)?(?:[-–]\d+(?:\.\d+)?)?\/10 RPE))(?:\s+[-–\u2014]\s+(.+))?$/i;

type Item = { kind: 'heading' | 'steps' | 'text'; lines: string[] };

function workoutTitle(title: string): string {
  return title.trim().replace(/^([A-Z]\d?)\.(?=\S)/, '$1. ');
}

function comparableTitle(text: string): string {
  return workoutTitle(text).replace(/:$/, '').toLowerCase();
}

function workoutContent(title: string, text: string) {
  const groups: Item[] = [];
  const notes: string[] = [];
  const normalizedTitle = comparableTitle(title);
  let group: Item | undefined;
  let titleRepeated = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      group = undefined;
      continue;
    }
    if (rpeChartReference.test(line)) continue;
    if (!titleRepeated && comparableTitle(line) === normalizedTitle) {
      titleRepeated = true;
      continue;
    }
    if (coachNote.test(line)) {
      notes.push(line);
      continue;
    }
    const intensity = intensityLine.exec(line);
    if (intensity?.[3]) notes.push(intensity[3]);
    const instruction = intensity?.[1] ?? line;
    const isStep = intensity || (line.length <= 105 && stepLine.test(line));
    const kind = sectionLabel.test(line) ? 'heading' : isStep ? 'steps' : 'text';
    if (kind !== 'heading' && group?.kind === kind) {
      group.lines.push(instruction);
    } else {
      group = { kind, lines: [instruction] };
      groups.push(group);
    }
  }
  return { groups, notes };
}

function prescription(line: string) {
  const total = /^(\d+(?:[-–]\d+)?) total sets?, athletes choice:$/i.exec(line);
  if (total) return { label: 'Volume', value: total[1].replace('-', '–') + ' sets · athlete’s choice' };

  const sets = /^(\d+(?:[-–]\d+)?) (?:sets? of|seturi de) (\d+(?:[-–]\d+)?) (reps|repetări)$/i.exec(line);
  if (sets) return {
    label: sets[3].toLowerCase() === 'reps' ? 'Sets × reps' : 'Seturi × repetări',
    value: sets[1] + ' × ' + sets[2] + ' ' + sets[3],
  };

  if (/^\d+(?:[-–]\d+)? steps? per leg$/i.test(line)) return { label: 'Execution', value: line };

  const rest = /^(rest|pauz[ăa])\s+(.+)$/i.exec(line.replace(/^[-–]\s*|\s+[-–]$/g, ''));
  if (rest) return {
    label: rest[1].toLowerCase() === 'rest' ? 'Rest' : 'Pauză',
    value: rest[2].toLowerCase() === 'as needed' ? 'As needed' : rest[2],
  };

  const intensity = intensityLine.exec(line);
  if (intensity) return { label: /^efort\b/i.test(line) ? 'Efort' : 'Effort', value: intensity[2] };
  return null;
}

function InstructionGroup({ kind, lines }: Item) {
  if (kind === 'heading') return <strong className={styles.instructionHeading}>{lines[0]}</strong>;
  if (kind === 'text') return <div className={styles.instructionText}>
    {lines.map((line, index) => <p key={index}>{line}</p>)}
  </div>;

  return <ul role="list" className={styles.instructionSteps}>
    {lines.map((line, index) => {
      const metric = prescription(line);
      return <li key={index}>
        {metric ? <div className={styles.prescriptionRow}>
          <span>{metric.label}</span><strong>{metric.value}</strong>
        </div> : line}
      </li>;
    })}
  </ul>;
}

export function WorkoutBlock({ block, index }: { block: OnlineProgramDay['blocks'][number]; index: number }) {
  const title = workoutTitle(block.title);
  const { groups, notes } = workoutContent(block.title, block.text);

  if (!groups.length && !notes.length && !block.videos.length) {
    if (!title) return null;
    const deload = comparableTitle(title) === 'deload week';
    return <aside className={styles.workoutNotice}>
      <strong>{title}</strong>
      {deload && <p>This week uses less volume or intensity to support recovery. Follow the targets in each session.</p>}
    </aside>;
  }

  return <details open className={styles.block}>
    <summary>{title || 'Blocul ' + (index + 1)}</summary>
    {groups.length > 0 && <div className={styles.instructions}>
      {groups.map((group, groupIndex) => <InstructionGroup key={groupIndex} {...group} />)}
    </div>}
    {block.videos.length > 0 && <div className={styles.videos}>
      {block.videos.map((video, videoIndex) => <a key={video + ':' + videoIndex}
        href={'https://www.youtube.com/watch?v=' + video} rel="noopener noreferrer" target="_blank">
        Demonstrație {videoIndex + 1} ↗
      </a>)}
    </div>}
    {notes.length > 0 && <details className={styles.coachNotes}>
      <summary>Coach notes <Icon nume="jos" marime={16} /></summary>
      <div>{notes.map((note, noteIndex) => <p key={noteIndex}>{note}</p>)}</div>
    </details>}
  </details>;
}
