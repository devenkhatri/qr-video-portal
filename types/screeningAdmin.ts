import type { LangImages, LangStrings } from './guideAdmin';

/** The fields of a screening question that an admin edits. */
export interface QuestionInput {
  weight: number;
  text: LangStrings;
  /** Guide point shown under "Learn more", or ''. */
  pointId: string;
  imagesOnly: boolean;
  imageUrls: LangImages;
  videoUrls: LangStrings;
}

/** A row of the screening_questions tab as the admin screen shows it. */
export interface AdminScreeningQuestion extends Omit<QuestionInput, 'weight'> {
  id: number;
  active: boolean;
  /** As typed in the Sheet, so a bad value can be seen and repaired. */
  weight: string;
  /** Why readers are not shown this row. */
  problem?: string;
  /** The row cannot be told apart by id, so it cannot be changed here. */
  locked?: boolean;
}

/** A row of the screening_tests tab as the admin screen edits it. */
export interface AdminTest {
  text: LangStrings;
  /** Position in the list as loaded, so the row's other columns move with it. New tests have none. */
  source?: number;
}

/** The screening_settings tab as the admin edits it. */
export interface AdminSettings {
  /** As stored; '' shows the built-in text. */
  who: LangStrings;
  /** As stored; '' opens the built-in point. */
  introPoints: { male: string; female: string };
  /** The user types asked to take the screening, as in use. */
  roles: string[];
}

/** A guide point the intro can be set to. Hidden and deleted points are not listed. */
export interface SettingsPoint {
  id: string;
  label: string;
  hasVideo: boolean;
}
