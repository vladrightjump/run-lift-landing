import type { OnlineProgram, OnlineProgramDay } from '../../../src/features/antrenament/data/onlineProgram';

const rest: OnlineProgramDay = { status: 'rest', title: '', blocks: [] };
export const program: OnlineProgram = {
  version: 1, title: 'Program HYROX', source: 'Sursă de test', sourceStart: '2026-09-07',
  weeks: Array.from({ length: 12 }, (_, index) => ({
    title: '',
    days: [{
      status: 'training', title: 'Sesiunea ' + (index + 1), blocks: [
        { title: 'DELOAD WEEK', text: 'DELOAD WEEK', videos: [] },
        {
          title: 'B.Walking Lunge',
          text: '2-4 TOTAL SETS, Athletes choice:\nB.Walking Lunge\n4 sets of 15 reps\nRest as needed\n15 steps per leg\nChoose a load you can carry for all sets.',
          videos: ['example1234', 'example5678'],
        },
        {
          title: 'Strength circuit',
          text: 'Two Total Sets:\nMax Dumbbell Curl\nRest 30 seconds\nMax Ring Rows\nRest 2min between sets',
          videos: [],
        },
      ],
    }, rest, rest, rest, rest, rest, rest],
  })),
};
