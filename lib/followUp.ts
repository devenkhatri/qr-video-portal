/**
 * What follows a screening at a camp: exams, tests, oncologist opinion and final outcome (DRNT-63).
 * A blank means nobody set it, and the score decides. No server imports: this is part of the browser
 * bundle.
 */

export const FOLLOW_FIELDS = [
  'followUp', 'via', 'breast', 'oral', 'tests', 'testsDone', 'opinion', 'outcome', 'site', 'remarks',
] as const;
export type FollowField = (typeof FOLLOW_FIELDS)[number];
/** The three exams, the tests and the oncologist opinion */
export const RESULT_FIELDS = ['via', 'breast', 'oral', 'tests', 'opinion'] as const;

export type FollowUp = Record<FollowField, string>;

export const NO_FOLLOW_UP: FollowUp = {
  followUp: '', via: '', breast: '', oral: '', tests: '', testsDone: '', opinion: '', outcome: '', site: '', remarks: '',
};

export const FIELD_NAMES: Record<FollowField, string> = {
  followUp: 'Follow-up',
  via: 'VIA exam',
  breast: 'Breast exam',
  oral: 'Oral exam',
  tests: 'Tests',
  testsDone: 'Tests done',
  opinion: 'Oncologist opinion',
  outcome: 'Final outcome',
  site: 'Suspected site',
  remarks: 'Remarks',
};

/** Blank is Pending */
export const RESULT_NAMES = { '': 'Pending', not_done: 'Not done', abnormal: 'Abnormal', normal: 'Normal' };
export const OUTCOME_NAMES = { pending: 'Pending', normal: 'Normal', pre_cancer: 'Pre-Cancer', cancer: 'Cancer' };
export type Outcome = keyof typeof OUTCOME_NAMES;

const RESULTS = Object.keys(RESULT_NAMES);
const CHOICES: Partial<Record<FollowField, string[]>> = {
  followUp: ['', 'yes', 'no'],
  via: RESULTS,
  breast: RESULTS,
  oral: RESULTS,
  tests: RESULTS,
  opinion: RESULTS,
  outcome: ['', ...Object.keys(OUTCOME_NAMES)],
};
export const TEXT_LIMITS = { testsDone: 200, site: 200, remarks: 500 };

const suggested = (score: number) => score >= 1;

export const needsFollowUp = (f: FollowUp, score: number): boolean => (f.followUp ? f.followUp === 'yes' : suggested(score));

/** Only a score of 0 with no follow-up is Normal by itself. */
export const outcomeOf = (f: FollowUp, score: number): Outcome =>
  (f.outcome as Outcome) || (!suggested(score) && !needsFollowUp(f, score) ? 'normal' : 'pending');

export const hasResult = (f: Partial<FollowUp>): boolean => RESULT_FIELDS.some(field => Boolean(f[field]));

/** A result means follow-up, unless "Not needed" is being chosen, which saving will refuse. */
export const effective = (f: FollowUp): FollowUp => (hasResult(f) && f.followUp !== 'no' ? { ...f, followUp: 'yes' } : f);

/** What to store for what is on screen: a choice equal to the suggestion stays blank, so it follows the score. */
export function overrides(chosen: FollowUp, score: number): FollowUp {
  const stored = { ...chosen };
  if (hasResult(chosen)) stored.followUp = 'yes';
  else if (chosen.followUp && (chosen.followUp === 'yes') === suggested(score)) stored.followUp = '';
  if (chosen.outcome === outcomeOf({ ...stored, outcome: '' }, score)) stored.outcome = '';
  return stored;
}

export const scoreDisagrees = (f: FollowUp, score: number): boolean => needsFollowUp(f, score) !== suggested(score);

export function cleanChanges(input: unknown): { changes: Partial<FollowUp> } | { error: string } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const changes: Partial<FollowUp> = {};
  for (const field of FOLLOW_FIELDS) {
    if (raw[field] === undefined) continue;
    const value = typeof raw[field] === 'string' ? (raw[field] as string).trim() : null;
    const choices = CHOICES[field];
    if (value === null || (choices && !choices.includes(value))) return { error: `Choose a value for ${FIELD_NAMES[field]}.` };
    const limit = TEXT_LIMITS[field as keyof typeof TEXT_LIMITS];
    if (limit && value.length > limit) return { error: `Keep ${FIELD_NAMES[field]} to ${limit} characters.` };
    changes[field] = value;
  }
  return { changes };
}

/** The screen asks for the outcome once a result has just been recorded and the outcome is still Pending. */
export function asksOutcome(chosen: FollowUp, shown: FollowUp, score: number): boolean {
  const recorded = RESULT_FIELDS.some(field => chosen[field] && chosen[field] !== shown[field]);
  return recorded && outcomeOf(overrides(chosen, score), score) === 'pending';
}
