import styles from './OnlineProgramReader.module.css';

const rpeChartReference = /^RPE\s+Chart\s*:\s*https?:\/\/\S+$/i;
const sectionLabel = /^(?:(?:odd|even)(?: sets?)?|scoring|videos|standards|for time|(?:mobility )?flow|minute \d+|set \d+)\s*[:–-]?$/i;
const stepLine = /^(?:[-–]\s*)?(?:\d|rest\b|pauz[ăa](?=\s|:|$)|run\b|walk\b|row\b|ski\b|efort\b)/i;
const volumeLine = /^\d[\d–+/-]*\s+(?:alternating\s+|total\s+)?(?:sets?|rounds?|seturi)\b/i;

type Item = { kind: 'heading' | 'steps' | 'notes'; lines: string[] };

export function workoutTitle(title: string): string {
  return title.trim().replace(/^([A-Z]\d?)\.(?=\S)/, '$1. ');
}

function comparableTitle(text: string): string {
  return workoutTitle(text).replace(/:$/, '').toLowerCase();
}

function groupInstructions(title: string, text: string): Item[] {
  const groups: Item[] = [];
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
    const kind = sectionLabel.test(line) ? 'heading' : line.length <= 105 && stepLine.test(line) ? 'steps' : 'notes';
    if (kind !== 'heading' && group?.kind === kind) {
      group.lines.push(line);
    } else {
      group = { kind, lines: [line] };
      groups.push(group);
    }
  }
  return groups;
}

export function WorkoutInstructions({ title, text }: { title: string; text: string }) {
  const groups = groupInstructions(title, text);
  if (!groups.length) return null;

  return <div className={styles.instructions}>
    {groups.map(({ kind, lines }, index) => {
      if (kind === 'heading') return <strong className={styles.instructionHeading} key={index}>{lines[0]}</strong>;
      if (kind === 'steps') return <ul className={styles.instructionSteps} key={index}>
        {lines.map((line, stepIndex) => <li key={stepIndex}>
          {volumeLine.test(line) ? <strong>{line}</strong> : line}
        </li>)}
      </ul>;
      return <div className={styles.instructionNotes} key={index}>
        {lines.map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}
      </div>;
    })}
  </div>;
}
