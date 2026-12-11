type OnlineProgramBlock = { title: string; text: string; videos: string[] };
export type OnlineProgramDay = {
  status: 'training' | 'rest' | 'unverified';
  title: string;
  blocks: OnlineProgramBlock[];
};

export type OnlineProgram = {
  version: 1;
  title: string;
  source: string;
  sourceStart: string;
  weeks: { title: string; days: OnlineProgramDay[] }[];
};

export const programWeekdays = ['Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm', 'Dum'];
export const programWeekdayIndex = (date: Date) => (date.getUTCDay() + 6) % 7;
export const parseProgramDate = (value: string) => new Date(value + 'T00:00:00Z');

export function validProgramDate(value: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = parseProgramDate(value);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function hasFields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function boundedText(value: unknown, max: number, required = false): value is string {
  return typeof value === 'string' && [...value].length <= max && (!required || value.trim() !== '');
}

function validBlock(value: unknown): value is OnlineProgramBlock {
  return hasFields(value, ['title', 'text', 'videos']) && boundedText(value.title, 160)
    && boundedText(value.text, 16_000, true) && Array.isArray(value.videos) && value.videos.length <= 20
    && value.videos.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id));
}

function validDay(value: unknown): value is OnlineProgramDay {
  if (!hasFields(value, ['status', 'title', 'blocks']) || !Array.isArray(value.blocks)) return false;
  if (value.status === 'training') {
    return boundedText(value.title, 160, true) && value.blocks.length > 0 && value.blocks.length <= 30
      && value.blocks.every(validBlock);
  }
  return (value.status === 'rest' || value.status === 'unverified')
    && boundedText(value.title, 160) && value.blocks.length === 0;
}

function validWeek(value: unknown): value is OnlineProgram['weeks'][number] {
  return hasFields(value, ['title', 'days']) && boundedText(value.title, 120)
    && Array.isArray(value.days) && value.days.length === 7 && value.days.every(validDay);
}

export function parseOnlineProgram(value: unknown): OnlineProgram | null {
  if (!hasFields(value, ['version', 'title', 'source', 'sourceStart', 'weeks']) || value.version !== 1 ||
      !boundedText(value.title, 120, true) || !boundedText(value.source, 200) ||
      typeof value.sourceStart !== 'string' || (value.sourceStart !== '' && !validProgramDate(value.sourceStart)) ||
      !Array.isArray(value.weeks) || value.weeks.length < 1 || value.weeks.length > 24 ||
      !value.weeks.every(validWeek) || new TextEncoder().encode(JSON.stringify(value)).length > 1_500_000) return null;
  return {
    version: 1, title: value.title, source: value.source, sourceStart: value.sourceStart,
    weeks: value.weeks.map(week => ({
      title: week.title, days: week.days.map(day => ({
        status: day.status, title: day.title, blocks: day.blocks.map(({ title, text, videos }) => ({ title, text, videos })),
      })),
    })),
  };
}

export function onlineProgramHasGaps(program: OnlineProgram): boolean {
  return program.weeks.some(week => week.days.some(day => day.status === 'unverified'));
}
