/** The rules for what follows a screening at a camp (DRNT-63). The suggestion is a medical rule. */
import { describe, expect, it } from 'vitest';
import {
  asksOutcome, cleanChanges, hasResult, needsFollowUp, NO_FOLLOW_UP, outcomeOf, overrides, scoreDisagrees, type FollowUp,
} from '@/lib/followUp';

const f = (x: Partial<FollowUp>): FollowUp => ({ ...NO_FOLLOW_UP, ...x });

describe('what the score suggests', () => {
  it('score 0 suggests no follow-up and Normal; 1 or more suggests follow-up and Pending', () => {
    expect([needsFollowUp(NO_FOLLOW_UP, 0), outcomeOf(NO_FOLLOW_UP, 0)]).toEqual([false, 'normal']);
    expect([needsFollowUp(NO_FOLLOW_UP, 1), outcomeOf(NO_FOLLOW_UP, 1)]).toEqual([true, 'pending']);
  });

  it('is changed by what the camp person chose', () => {
    expect(needsFollowUp(f({ followUp: 'yes' }), 0)).toBe(true);
    expect(needsFollowUp(f({ followUp: 'no' }), 5)).toBe(false);
    expect(outcomeOf(f({ outcome: 'cancer' }), 0)).toBe('cancer');
  });

  it('never marks a score of 1 or more Normal by itself', () => {
    expect(outcomeOf(f({ followUp: 'no' }), 3)).toBe('pending');
  });

  it('keeps a score of 0 marked for follow-up as Pending', () => {
    expect(outcomeOf(f({ followUp: 'yes' }), 0)).toBe('pending');
  });
});

describe('what is stored', () => {
  it('keeps only what differs from the suggestion', () => {
    expect(overrides(f({ followUp: 'yes', outcome: 'pending' }), 2)).toEqual(NO_FOLLOW_UP);
    expect(overrides(f({ followUp: 'no', outcome: 'normal' }), 0)).toEqual(NO_FOLLOW_UP);
    expect(overrides(f({ followUp: 'yes' }), 0).followUp).toBe('yes');
    expect(overrides(f({ outcome: 'normal' }), 2).outcome).toBe('normal');
  });

  it('a recorded result means follow-up, even if the score later says none', () => {
    expect(overrides(f({ breast: 'normal' }), 2).followUp).toBe('yes');
    expect(hasResult(f({ opinion: 'not_done' }))).toBe(true);
    expect(hasResult(f({ remarks: 'Came late' }))).toBe(false);
  });

  it('says when the score now suggests something else', () => {
    expect(scoreDisagrees(f({ followUp: 'yes' }), 0)).toBe(true);
    expect(scoreDisagrees(f({ followUp: 'no' }), 2)).toBe(true);
    expect(scoreDisagrees(f({ followUp: 'yes' }), 2)).toBe(false);
    expect(scoreDisagrees(NO_FOLLOW_UP, 0)).toBe(false);
  });
});

describe('what is accepted', () => {
  it('refuses an unknown value and over-long text, and ignores unknown names', () => {
    expect(cleanChanges({ via: 'maybe' })).toHaveProperty('error');
    expect(cleanChanges({ outcome: 'abnormal' })).toHaveProperty('error');
    expect(cleanChanges({ remarks: 'x'.repeat(501) })).toHaveProperty('error');
    expect(cleanChanges({ site: 'x'.repeat(201) })).toHaveProperty('error');
    expect(cleanChanges({ score: '9', via: 'abnormal' })).toEqual({ changes: { via: 'abnormal' } });
  });

  it('trims text and takes a blank as unset', () => {
    expect(cleanChanges({ testsDone: '  Biopsy ', via: '' })).toEqual({ changes: { testsDone: 'Biopsy', via: '' } });
  });
});

describe('asking for the final outcome', () => {
  it('is asked after a result is recorded while the outcome is Pending', () => {
    expect(asksOutcome(f({ via: 'normal' }), NO_FOLLOW_UP, 0)).toBe(true);
    expect(asksOutcome(f({ tests: 'not_done' }), NO_FOLLOW_UP, 3)).toBe(true);
  });

  it('is not asked when no result was recorded, or an outcome is chosen', () => {
    expect(asksOutcome(f({ remarks: 'Later' }), NO_FOLLOW_UP, 3)).toBe(false);
    expect(asksOutcome(f({ via: 'normal' }), f({ via: 'normal' }), 3)).toBe(false);
    expect(asksOutcome(f({ via: '' }), f({ via: 'normal' }), 3)).toBe(false);
    expect(asksOutcome(f({ via: 'normal', outcome: 'normal' }), NO_FOLLOW_UP, 3)).toBe(false);
  });
});
