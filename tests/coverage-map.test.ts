/**
 * Every server route and lib module must be listed here: either with the test file that covers it,
 * or as `skip:` with a reason. A new file that isn't listed fails the run, so new code can't
 * slip in without someone deciding how it is tested.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// admin.test.ts finds admin routes by itself and checks that each one requires sign-in
const ADMIN = 'admin.test.ts';

const COVERAGE: Record<string, string> = {
  'lib/theme.ts': 'theme.test.ts',
  'app/api/check-user/route.ts': 'registration.test.ts',
  'app/api/register/route.ts': 'registration.test.ts',
  'app/api/track-view/route.ts': 'registration.test.ts',
  'app/api/screening/route.ts': 'screening.test.ts',
  'app/api/screening/config/route.ts': 'screening.test.ts',
  'app/api/whatsapp/webhook/route.ts': 'whatsapp.test.ts',
  'app/api/whatsapp/send-due/route.ts': 'whatsapp-content.test.ts',
  'app/api/admin/whatsapp/broadcast/route.ts': 'whatsapp-content.test.ts',
  'app/api/admin/whatsapp/sends/route.ts': 'whatsapp-content.test.ts',
  'app/api/admin/whatsapp/sends/stats/route.ts': 'whatsapp-content.test.ts',
  'app/api/quiz-attempt/route.ts': 'quiz.test.ts',
  'app/api/v1/changes/route.ts': 'partner-api.test.ts',
  'app/api/v1/chapters/[id]/route.ts': 'partner-api.test.ts',
  'app/api/v1/chapters/route.ts': 'partner-api.test.ts',
  'app/api/v1/languages/route.ts': 'partner-api.test.ts',
  'app/api/v1/points/[id]/route.ts': 'partner-api.test.ts',

  'app/api/admin/api-usage/route.ts': ADMIN,
  'app/api/admin/chapters/route.ts': ADMIN,
  'app/api/admin/content/route.ts': ADMIN,
  'app/api/admin/insights/route.ts': ADMIN,
  'app/api/admin/login/route.ts': ADMIN,
  'app/api/admin/partners/[id]/route.ts': ADMIN,
  'app/api/admin/partners/[id]/tokens/route.ts': ADMIN,
  'app/api/admin/partners/route.ts': ADMIN,
  'app/api/admin/quiz-stats/route.ts': ADMIN,
  'app/api/admin/quiz/route.ts': ADMIN,
  'app/api/admin/screening/route.ts': ADMIN,
  'app/api/admin/screening/questions/route.ts': 'screening-admin.test.ts',
  'app/api/admin/screening/tests/route.ts': 'screening-tests-admin.test.ts',
  'app/api/admin/screening/settings/route.ts': 'screening-settings-admin.test.ts',
  'app/api/admin/settings/route.ts': ADMIN,
  'app/api/admin/stats/route.ts': ADMIN,
  'app/api/admin/tokens/[tokenId]/route.ts': ADMIN,
  'app/api/admin/users/[id]/route.ts': ADMIN,
  'app/api/admin/users/route.ts': ADMIN,
  'app/api/admin/whatsapp/consents/route.ts': 'whatsapp-admin.test.ts',
  'app/api/admin/whatsapp/plan/route.ts': 'whatsapp-admin.test.ts',

  'lib/adminAuth.ts': ADMIN,
  'lib/session.ts': ADMIN,
  'lib/staffAuth.ts': 'staff-auth.test.ts',
  'lib/staffLogin.ts': 'staff-login.test.ts',
  'lib/district.ts': 'staff-manage.test.ts',
  'lib/staffManage.ts': 'staff-manage.test.ts',
  'lib/campAuth.ts': 'camp-api.test.ts',
  'lib/followUp.ts': 'follow-up.test.ts',
  'app/api/camp/people/route.ts': 'camp-api.test.ts',
  'app/api/camp/people/search/route.ts': 'camp-api.test.ts',
  'app/api/camp/reports/route.ts': 'camp-api.test.ts',
  'app/api/camp/reports/download/route.ts': 'camp-api.test.ts',
  'lib/campReportData.ts': 'camp-people.test.ts',
  'app/api/camp/follow-ups/route.ts': 'camp-api.test.ts',
  'app/api/camp/screening/route.ts': 'camp-api.test.ts',
  'lib/campFields.ts': 'camps.test.ts',
  'lib/personFields.ts': 'camp-people.test.ts',
  'lib/campPeople.ts': 'camp-people.test.ts',
  'lib/campRegistration.ts': 'camp-registration.test.ts',
  'lib/campReport.ts': 'camp-report.test.ts',
  'lib/campTab.ts': 'camps.test.ts',
  'lib/camps.ts': 'camps.test.ts',
  'lib/campDevice.ts': 'camp-device.test.ts',
  'lib/campSync.ts': 'camp-sync.test.ts',
  'app/api/camp/me/route.ts': 'camp-api.test.ts',
  'app/api/camp/camps/assign/route.ts': 'camp-api.test.ts',
  'app/api/camp/camps/route.ts': 'camp-api.test.ts',
  'app/api/camp/staff/route.ts': 'camp-api.test.ts',
  'app/api/camp/staff/[id]/route.ts': 'camp-api.test.ts',
  'app/api/camp/staff/[id]/resend/route.ts': 'camp-api.test.ts',
  'app/api/admin/login/code/route.ts': 'staff-login.test.ts',
  'app/api/admin/login/verify/route.ts': 'staff-login.test.ts',
  'lib/guideAdmin.ts': ADMIN,
  'lib/quizAdmin.ts': ADMIN,
  'lib/guide.ts': 'guide.test.ts',
  'lib/imageUrl.ts': 'guide.test.ts',
  'lib/languages.ts': 'language.test.ts',
  'lib/langCookie.ts': 'language.test.ts',
  'lib/langServer.ts': 'skip: needs a live request',
  'lib/progress.ts': 'guide.test.ts',
  'lib/youtube.ts': 'guide.test.ts',
  'lib/mobile.ts': 'registration.test.ts',
  'lib/screening.ts': 'screening.test.ts',
  'lib/screeningSheet.ts': 'screening.test.ts',
  'lib/screeningAdmin.ts': 'screening-admin.test.ts',
  'lib/screeningDiff.ts': 'screening-admin.test.ts',
  'lib/screeningTestsAdmin.ts': 'screening-tests-admin.test.ts',
  'lib/screeningSettingsAdmin.ts': 'screening-settings-admin.test.ts',
  'lib/screeningConfig.ts': 'screening.test.ts',
  'lib/screeningClientConfig.ts': 'screening.test.ts',
  'lib/screeningDraft.ts': 'screening.test.ts',
  'lib/partnerApi/content.ts': 'partner-api.test.ts',
  'lib/partnerApi/ip.ts': 'partner-api.test.ts',
  'lib/partnerApi/partners.ts': 'partner-api.test.ts',
  'lib/partnerApi/tokens.ts': 'partner-api.test.ts',
  'lib/partnerApi/withPartnerAuth.ts': 'partner-api.test.ts',

  // Admin report calculations: their screens are checked to load, the numbers are not
  'lib/userAnalytics.ts': 'skip: figures not verified, only that the admin routes load',
  'lib/quizStats.ts': 'skip: figures not verified, only that the admin route loads',
  'lib/apiLog.ts': 'skip: needs Supabase',
  'lib/supabase.ts': 'skip: needs Supabase',
  'lib/partnerApi/alerts.ts': 'skip: needs Supabase data',
  'lib/partnerApi/adminHttp.ts': 'skip: small helpers used by admin routes',
  'lib/sheets.ts': 'sheets-auth.test.ts', // the sign-in only; every other test uses the fake Sheet
  'lib/accent.ts': 'skip: styling',
  'lib/settings.ts': 'settings.test.ts',
  'lib/settingKeys.ts': 'settings.test.ts',
  'lib/settingsClient.ts': 'settings.test.ts',
  'lib/homeContent.ts': 'language.test.ts',
  'lib/homeLink.ts': 'home-link.test.ts',
  'lib/registrationStrings.ts': 'skip: static text',
  'lib/shareStrings.ts': 'skip: static text',
  'lib/siteShare.ts': 'share.test.ts',
  'lib/strings.ts': 'skip: static text',
  'lib/site.ts': 'skip: constants',
  'lib/requestOrigin.ts': 'skip: needs a live request',
  'lib/useReadingSize.ts': 'skip: browser behaviour',
  'lib/useRegistrationGate.ts': 'home-link.test.ts', // only readRegistered; the hooks are browser behaviour
  'lib/useScreeningStatus.ts': 'skip: browser behaviour',
  'lib/whatsapp/text.ts': 'whatsapp.test.ts',
  'lib/whatsapp/store.ts': 'whatsapp.test.ts',
  'lib/whatsapp/messenger.ts': 'whatsapp.test.ts',
  'lib/whatsapp/consent.ts': 'whatsapp.test.ts',
  'lib/whatsapp/msg91.ts': 'whatsapp.test.ts',
  'lib/whatsapp/consentList.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/consentSearch.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/consentStats.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/figures.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/plan.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/planKeys.ts': 'whatsapp-admin.test.ts',
  'lib/whatsapp/schedule.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/sends.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/readers.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/library.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/chat.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/deliver.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/sendDue.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/broadcast.ts': 'whatsapp-content.test.ts',
  'lib/whatsapp/sendList.ts': 'whatsapp-content.test.ts',
};

const filesIn = (dir: string, match: (f: string) => boolean) =>
  (readdirSync(join(process.cwd(), dir), { recursive: true }) as string[]).filter(match).map(f => `${dir}/${f}`);

const sources = [
  ...filesIn('app/api', f => f.endsWith('route.ts')),
  ...filesIn('lib', f => f.endsWith('.ts')),
];

describe('coverage map', () => {
  it('lists every route and lib file', () => {
    const unlisted = sources.filter(f => !COVERAGE[f]);
    expect(unlisted, 'Add a test for these and list them in tests/coverage-map.test.ts').toEqual([]);
  });

  it('has no entries for files that no longer exist', () => {
    expect(Object.keys(COVERAGE).filter(f => !sources.includes(f))).toEqual([]);
  });

  it('only names test files that exist', () => {
    const missing = Object.values(COVERAGE).filter(v => !v.startsWith('skip:') && !existsSync(join(process.cwd(), 'tests', v)));
    expect(missing).toEqual([]);
  });
});
