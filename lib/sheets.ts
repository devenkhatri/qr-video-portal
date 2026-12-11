import { google } from 'googleapis';

function getAuth() {
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  return new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: privateKey,
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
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
} as const;
