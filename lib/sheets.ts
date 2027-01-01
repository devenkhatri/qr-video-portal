import { google } from 'googleapis';

// One client per server instance: it keeps its access token until shortly before it expires. A new client
// for every call asked Google for a new token each time, and a refused token failed the whole request
let auth: InstanceType<typeof google.auth.GoogleAuth> | undefined;

function getAuth() {
  auth ??= new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return auth;
}

export function getSheetsClient() {
  return google.sheets({ version: 'v4', auth: getAuth() });
}

export const SHEET_ID = process.env.GOOGLE_SHEET_ID!;

export const RANGES = {
  registrations: 'registrations!A:Q',
  analytics: 'analytics!A:E',
  // A:Z so columns added later (e.g. updated_at) are read; columns are matched by header name
  chapters: 'chapters!A:Z',
  points: 'points!A:Z',
  quiz: 'quiz!A:M',
  quizAttempts: 'quiz_attempts!A:K',
  settings: 'settings!A:C',
  screeningQuestions: 'screening_questions!A:Z',
  screeningBands: 'screening_bands!A:Z',
  screeningTests: 'screening_tests!A:Z',
  screeningSettings: 'screening_settings!A:C',
  camps: 'camps!A:Z',
  // Wider than the others: the app's own columns nearly fill A:Z
  campPeople: 'camp_people!A:AZ',
} as const;

/** Google allows about 60 reads a minute; past that every call fails with 429 until the minute is over. */
export const isQuotaError = (error: unknown) => (error as { code?: unknown } | null)?.code === 429;

export const QUOTA_MESSAGE = 'Google Sheets has reached its limit of reads per minute. Wait a minute, then press refresh.';
