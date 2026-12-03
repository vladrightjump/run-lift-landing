import type { FeedbackAdmin } from '../../../src/features/admin/zones/antrenamente/feedbackApi';

export const dateFeedback = (peste: Partial<FeedbackAdmin> = {}): FeedbackAdmin => ({
  from_date: '2026-09-08',
  through_date: '2026-10-07',
  total: 0,
  feelings: [0, 0, 0, 0],
  topics: [0, 0, 0, 0, 0, 0],
  comment_count: 0,
  comments: [],
  invites: [],
  ...peste,
});
