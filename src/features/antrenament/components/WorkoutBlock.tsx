import { useId, useState } from 'react';
import { PlayIcon } from '@phosphor-icons/react/Play';
import type { OnlineProgramDay } from '../data/onlineProgram';
import { Icon } from '../../../shared/ui/Icon';
import { Suprapunere } from '../../../shared/ui/Suprapunere';
import styles from './OnlineProgramReader.module.css';

const rpeChartReference = /^RPE\s+Chart\s*:\s*https?:\/\/\S+$/i;
const sectionLabel = /^(?:(?:odd|even)(?: sets?)?|(?:one|two|three|four|five|\d+) total sets?|scoring|videos|standards|for time|(?:mobility )?flow|minute \d+|set \d+)\s*[:–-]?$/i;
const stepLine = /^(?:[-–]\s*)?(?:\d|rest\b|pauz[ăa](?=\s|:|$)|run\b|walk\b|row\b|ski\b|max\b|efort\b)/i;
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

  const intensity = intensityLine.exec(line);
  if (intensity) return { label: /^efort\b/i.test(line) ? 'Efort' : 'Effort', value: intensity[2] };
  return null;
}

function restPrescription(line: string) {
  const rest = /^(rest|pauz[ăa])\s+(.+)$/i.exec(line.replace(/^[-–]\s*|\s+[-–]$/g, ''));
  if (!rest) return null;

  const value = rest[2]
    .replace(/^as needed\b/i, 'As needed')
    .replace(/^(\d+(?:[.,]\d+)?(?:[-–]\d+)?)(?=min(?:utes?|s)?\b|sec(?:onds?|s)?\b|s\b)/i, '$1 ');
  const betweenSets = /^(.+)\s+(between sets|între seturi)$/i.exec(value);
  const label = rest[1].toLowerCase() === 'rest' ? 'Rest' : 'Pauză';
  return {
    label: betweenSets ? label + ' ' + betweenSets[2].toLowerCase() : label,
    duration: betweenSets?.[1] ?? value,
    betweenSets: Boolean(betweenSets),
  };
}

function InstructionGroup({ kind, lines }: Item) {
  if (kind === 'heading') return <strong className={styles.instructionHeading}>{lines[0]}</strong>;
  if (kind === 'text') return <div className={styles.instructionText}>
    {lines.map((line, index) => <p key={index}>{line}</p>)}
  </div>;

  return <ul role="list" className={styles.instructionSteps}>
    {lines.map((line, index) => {
      const rest = restPrescription(line);
      if (rest) return <li key={index} className={styles.restStep} data-between-sets={rest.betweenSets}>
        <Icon nume="ceas" marime={16} />
        <span>{rest.label}</span>
        <strong>{rest.duration}</strong>
      </li>;
      const metric = prescription(line);
      return <li key={index}>
        {metric ? <div className={styles.prescriptionRow}>
          <span>{metric.label}</span><strong>{metric.value}</strong>
        </div> : line}
      </li>;
    })}
  </ul>;
}

const videoUrl = (id: string) => 'https://www.youtube.com/watch?v=' + id;

function WorkoutVideos({ title, videos }: { title: string; videos: string[] }) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const label = 'Video pentru ' + title;
  const close = () => setTrigger(null);

  if (videos.length === 1) return <a className={styles.videoAction} aria-label={label}
    href={videoUrl(videos[0])} target="_blank" rel="noopener noreferrer">
    <PlayIcon size={16} weight="fill" aria-hidden="true" />
    <span className={styles.videoLabel}>Video</span>
  </a>;

  return <>
    <button type="button" className={styles.videoAction} aria-label={label + ', ' + videos.length + ' clipuri'}
      aria-haspopup="dialog" aria-expanded={trigger !== null} onClick={event => setTrigger(event.currentTarget)}>
      <PlayIcon size={16} weight="fill" aria-hidden="true" />
      <span className={styles.videoLabel}>Video</span>
      <span>{videos.length}</span>
    </button>
    {trigger && <Suprapunere tip="popover" titlu="Videouri demonstrative" ancora={trigger}
      clasa={styles.picker} clasaFundal={styles.pickerBackdrop} onInchide={close}>
      <ul role="list" className={styles.videoOptions}>
        {videos.map((id, index) => <li key={id + ':' + index}>
          <a href={videoUrl(id)} target="_blank" rel="noopener noreferrer">
            <PlayIcon size={16} aria-hidden="true" /> Video {index + 1}
          </a>
        </li>)}
      </ul>
    </Suprapunere>}
  </>;
}

export function WorkoutBlock({ block, index }: { block: OnlineProgramDay['blocks'][number]; index: number }) {
  const [expanded, setExpanded] = useState(true);
  const titleId = useId();
  const contentId = useId();
  const title = workoutTitle(block.title);
  const label = title || 'Blocul ' + (index + 1);
  const { groups, notes } = workoutContent(block.title, block.text);
  const hasInstructions = groups.length > 0 || notes.length > 0;

  if (!hasInstructions && !block.videos.length) {
    if (!title) return null;
    const deload = comparableTitle(title) === 'deload week';
    return <aside className={styles.workoutNotice}>
      <strong>{title}</strong>
      {deload && <p>This week uses less volume or intensity to support recovery. Follow the targets in each session.</p>}
    </aside>;
  }

  return <article className={styles.block} aria-labelledby={titleId}>
    <header className={styles.exerciseHeader} data-open={hasInstructions && expanded}>
      <h4 id={titleId}>
        {hasInstructions
          ? <button type="button" className={styles.exerciseTitle} aria-expanded={expanded} aria-controls={contentId}
            onClick={() => setExpanded(previous => !previous)}><Icon nume="jos" marime={16} />{label}</button>
          : label}
      </h4>
      {block.videos.length > 0 && <WorkoutVideos title={label} videos={block.videos} />}
    </header>
    {hasInstructions && <div id={contentId} hidden={!expanded}>
      {groups.length > 0 && <div className={styles.instructions}>
        {groups.map((group, groupIndex) => <InstructionGroup key={groupIndex} {...group} />)}
      </div>}
      {notes.length > 0 && <details className={styles.coachNotes}>
        <summary>Coach notes <Icon nume="jos" marime={16} /></summary>
        <div>{notes.map((note, noteIndex) => <p key={noteIndex}>{note}</p>)}</div>
      </details>}
    </div>}
  </article>;
}
