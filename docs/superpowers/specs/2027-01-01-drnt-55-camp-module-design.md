# Camp module (DRNT-55): design

Status: approved. Steps 1 to 5 are built, and the reader accounts added on 2027-01-01.

Where this differs from the Jira text, this document is newer.
Items marked **(assumed)** were filled in without a decision. Check those first.

## Intent

The Mehsana district government runs camps with us. The module is a pilot to test that model:
create a camp, enter people with a self-screening score, follow up those who need it, and report
per camp and per district.

## Goals

- Staff create camps and enter people on a mobile or computer, with or without internet.
- Nothing entered offline is lost, and staff can always see what has not yet synced.
- Everyone needing follow-up can be found again and followed to a final outcome.
- Camp and district reports that can be given to officials.

## Not in this pilot

AI/OMR scanning (DRNT-61), WhatsApp verification or messages to camp people, geography master
data, printable screening forms (DRNT-21),
camp photos, and the Supabase move (DRNT-40).

## Would count as failure

- A saved entry disappears, or appears twice.
- A staff member sees people outside their access.
- The reader site behaves differently.

## Approaches

| Approach | Trade-off |
|---|---|
| **Installable web app (chosen)** | One build for mobile and computer. Needs a service worker and an on-device store. |
| Queue only while the page stays open | Much less work, but a reload offline loses access to the screens. |
| Native app | A second codebase. Computers still need the web version. |

## Roles and access (DRNT-64)

| | Super admin | Manager | Camp creator |
|---|---|---|---|
| Invite staff | managers and camp creators | camp creators | nobody |
| Create camps | yes | yes | yes |
| Assign camp creators to a camp | yes | yes | no |
| See and follow up people | all | all | own and assigned camps |
| Reports | all districts | all districts | own and assigned camps **(assumed)** |
| Guidebook admin, partners, analytics | yes | no | no |

- Sign-in is the existing emailed code. Invited staff get the sign-in page address, not a link.
- The server checks access on every request.
- District matching ignores capitals and extra spaces. District names already in use are suggested
  while typing.
- Nobody can disable or demote themselves, and one active super admin must always remain.
- Super admins are not added or promoted on the Staff screen; they are added by hand in Supabase.
- The Manager role replaced District admin on 2027-01-01. Managers manage all camps and camp
  creators in every district, and have no district. A camp creator's district is optional.
- Where a camp creator has a district, it is filled into new camps, editable **(assumed)**;
  otherwise they type it.

**Assigned camps (added 2027-01-02).** A manager or super admin can give a camp to several camp
creators. Its creator always keeps it.

- Assigned camp creators add people, follow them up, search and see the camp's reports, named list
  included **(assumed)**. Their device keeps the camp's people for offline use, as for their own.
- They cannot change the camp's date or place **(assumed)**.
- Assigning needs internet and is recorded. Held in the `assigned_to` column of the `camps` tab.
- A removed person loses the camp at their next sync. Until then, up to 72 hours offline, it stays on
  their device, and what they had not sent is refused and kept there, listed with the reason on their camp screen.
  There is no way to discard those entries.
- Saving an Assign screen is refused if the list changed after it was opened.

## Data

Camp data goes in the existing Google Sheet. Staff accounts and the audit log stay in Supabase.

- `camps` tab: camp id, date, country, state, district, taluka, PHC, village, camp type,
  organiser, supporter, created by, created at, updated at.
- `camp_people` tab: person id, camp id, screening date, name, age, sex, mobile, consent time,
  answers, score, follow-up needed, VIA exam, breast exam, oral exam, tests status, tests done,
  oncologist opinion, final outcome, suspected site, remarks, created by, created at, updated at,
  details at, follow-up times (when each follow-up field last changed).
- Ids are made on the device. The server writes by id, so a retried sync updates the same row.
  Reads collapse any repeated id to the newest, because a Sheet cannot enforce uniqueness.
- Geography is taken from the camp, not copied onto each person **(assumed)**.
- Each camp person is linked to a row of `registrations` by `user_id`. See Reader accounts.
- Sheet access must be limited to very few people: it holds health details.

## Screens

Under `/camp`, separate from the reader site and the guidebook admin. Screen text is in English;
screening questions can be shown in English, Hindi or Gujarati **(assumed)**.

**Create camp:** date, country (India), state (Gujarat), district, taluka, PHC, all required.
Also, **(assumed)** from the sample reports:

- Village, optional.
- Camp type: women, men or all.
- Organiser and supporter, optional, printed in report headings.

A saved camp can be corrected by its creator, a manager or a super admin. There is no delete
**(assumed)**.

**Add person:**

- Screening date, filled with today's date and editable, because a camp's entries can span days
  **(assumed)**.
- Name, age (1 to 120), sex (Male, Female, Other), 10-digit mobile. All required **(assumed)**.
- A repeated mobile number shows a warning but saves, because families share phones **(assumed)**.
- A consent tick is required to save. Draft wording **(assumed, needs review in all languages)**:
  "I agree that my details and answers are recorded for this health camp and used to contact me
  about follow-up."
- All questions on one screen, each preset to No. The questions and weights are the current ones,
  and every question is shown to everyone. They match the paper form used at recent camps.
- The score is shown and cannot be edited.
- Details and answers can be corrected later, which recalculates the score **(assumed)**.
- No delete in the app **(assumed)**.
- **Save and add next** keeps the camp open for quick typing from paper forms **(assumed)**.

**Follow-up:**

The rule in DRNT-63 is unchanged. The score pre-selects the result, and the camp person can
change it.

| Score | Pre-selected | Can change to |
|---|---|---|
| 0 | No follow-up, final outcome Normal | Follow-up needed, or another outcome |
| 1 or more | Follow-up needed, final outcome Pending | No follow-up, or another outcome |

- When follow-up is needed, the screen shows the exams, tests and oncologist opinion, each
  Pending (default), Not done, Abnormal or Normal. This is how a person with score 0 and a
  finding at the camp gets recorded.
- The clinical exam is three exams: VIA (cervix, women only), breast and oral **(assumed, from
  the camp report)**. Reports show Abnormal as Positive and Normal as Negative.
- Final outcome is Pending, Normal, Pre-Cancer or Cancer. After saving the actions, the screen
  asks for it. It can be left Pending.
- A result the camp person changed is kept if the answers are corrected later. The screen says
  that the score now suggests something else **(assumed)**.
- Suspected site and remarks are optional free text **(assumed)**.
- Tests have one status, plus a text field for which tests were done. A picking list replaces the
  text field once Dr. Nirav supplies it **(assumed, medical decision)**.

**Find a person:** District, Taluka, PHC, Camp, Person, limited by role, with search by name or
mobile.

## Offline and sync

- Camp creation, person entry and follow-up all work offline.
- A status line is always visible: online or offline, number waiting, last sync time, Sync now.
- Sync runs when the connection returns, after each save while online, and on Sync now.
- An entry the server refuses stays on the device, marked with the reason.
- The server calculates the score from the answers. If the questions changed while the device was
  offline and it cannot, it keeps the device's score and marks the person "check score".
- If two devices edit the same camp or person, the later save wins **(assumed)**, by when it was
  made, not when it synced. The older change stays on its device, marked with the newer values.
- A failed sync is retried by itself, and when the screen is looked at again.
- Unsynced entries are never deleted, including at sign-out, which warns first.
- After sync, the device keeps only what follow-up needs: name, mobile, age, sex, score,
  statuses, suspected site and remarks, for camps the signed-in person created.
- **Sign-in offline (assumed, please check):** the usual limits (8 hours, 2 hours idle) still apply
  to the server. A device that is offline keeps working for up to 72 hours after its last
  sign-in. After that, entry is blocked until sign-in, and waiting entries are kept.
- Sign-in itself needs internet. Each device is opened online once before a camp.
- A session that has ended, but whose sign-in is within 72 hours, keeps working online as well as
  offline: the screen asks for sign-in only to sync.
- A disabled account cannot sync or fetch, but what is already on its device stays readable for up
  to 72 hours. This stays so in step 3, with people's health details on the device
  (confirmed 2027-01-01).
- Every sync names who the device thinks is signed in; the server refuses it if that has changed.
- Supported: Chrome on Android and on computers. iPhone is not tested **(assumed)**.
- The service worker covers `/camp` only and does not cache patient data from the server.

## Reader accounts

`registrations` is the master record and `camp_people` the detail: one user can have rows in many
camps. A camp person can then sign in on the reader site with their mobile number.

- The link is made when a new person syncs. An offline entry has no user id until then.
- **One user per mobile number.** A number already registered links to that user, whatever the name.
  Where a number has several rows, the latest is used, as sign-in does.
- A number not registered gets a new row: name, age, sex, mobile, the camp's country, state and
  district, type "Normal Person" **(assumed)**. Its `source` is the camp id, so the registration can be
  traced to the camp. An existing user keeps the source they already have.
- An existing row's details are never changed.
- The row's screening columns (score, band, time, answers) are filled only when all four are empty
  and the camp person's name matches the row's name, ignoring capitals and extra spaces. A score
  marked "check score" is not copied. The time is the screening date.
- Each camp entry records whether it put the result on the account. Only that entry can remove or
  replace it, so a relative with the same answers cannot.
- Correcting an entry's answers, screening date, name or mobile removes its copy, and copies it again
  only if the account is empty and the name matches **(assumed)**. A result the user got themselves is
  never replaced.
- So correcting a name that was mistyped when the account was made removes the result from the
  account. It stays in the camp data.
- Correcting a mobile number links the person to the new number. The old number's row stays, without
  the copied result.
- Old copies are removed before the camp row is saved and new ones written after it, so a failed save
  can leave a result missing on an account, but not a wrong one.
- People entered before this change are not linked. They agreed to the earlier consent line.
- The consent line becomes: "I agree that my details and answers are recorded for this health camp,
  used to contact me about follow-up, and used to create my account on this website, which is opened
  with my mobile number." **(assumed wording)**
- Nothing is sent to the person when the account is made.

Known consequences:

- Sign-in asks for a mobile number only, so anyone who types it sees the name and the copied result.
- Camp accounts count as registrations in analytics and screening figures. Analytics "Sources" lists
  each camp by its id.
- Two devices syncing the same new number at the same moment can make two rows. The Users screen
  already shows rows with one number as one person.

**Admin Users screen** (super admin only, as now):

- The list marks users who attended a camp.
- Where a user joined through a camp, "Joined via" names the camp's PHC and date, not its id
  **(assumed)**.
- A user's details show each camp entry: date, place, the name entered there, score, follow-up,
  VIA, breast and oral exams, tests, oncologist opinion and final outcome.
- The CSV export gains a count of camps attended, and no health details **(assumed)**.

## Reports **(all assumed)**

Per camp, and per district for a date range with totals by taluka and PHC:

- Registered, by sex and by age group (under 30, 30-44, 45-59, 60 and over).
- Score 0, 1-3, and 4 and above, following the band limits already set in the Sheet.
- VIA, breast and oral exams: number examined, positive and negative, plus pending and not done.
- Tests and oncologist opinion by status, for those needing follow-up.
- Final outcomes, including Pending.

**Named list**, matching the report used now: serial number, screening date, taluka, village, name,
and the VIA, breast and oral results, under a heading with the camp type, date, organiser and
supporter. Age, sex and mobile are not on it.

Tapping a number lists those people, within the viewer's access. Both the counts and the named list
download as CSV and print. A manager and super admin can produce the named list for camps
they can see. Each download of names is recorded. Reports need internet and can be about a minute
old, because of the Google Sheets read limit.

## Audit

Invites, role changes, camp creation, person changes, and report downloads and prints are recorded
with who and when. Searches are not recorded.

## Delivery order

1. Staff invites and role access (DRNT-64).
2. Camps, with the offline store, sync and status line (DRNT-56).
3. Person entry and screening (DRNT-57).
4. Follow-up and final outcome (DRNT-63, 58, 59, 60).
5. Find a person and reports.

Each step ships with its tests. Sheets stays faked in tests, and new `lib/` and `app/api/` files are
added to the coverage map. Offline behaviour also gets a manual check on a real phone.

**Settled while building step 3:**

- A synced person's name, age, sex, mobile and date can be corrected offline; their answers only online.
- Follow-up columns are left blank until someone sets them, so step 4 applies the DRNT-63 rule to the score.
- A manager adding to a camp someone else created sees its list only online (step 5).
- The shared-mobile warning checks the people on the device, not the whole Sheet.
- A half-typed person is kept as a draft for the same user, and removed on save, cancel, sign-out or a change of user.
- The questions start in Gujarati, and the consent line is shown in the same language. The three wordings were approved on 2027-01-02; changing one needs approval again.

**Settled while building step 4:**

- A score of 1 or more is never marked Normal by itself: with "No follow-up" chosen, the outcome stays Pending until picked.
- "No follow-up" is refused while an exam, test or opinion has a result.
- Recording any result, Normal included, keeps the person in follow-up whatever the score.
- VIA is shown for Female only, and for anyone who already has a VIA result.
- Follow-up is its own screen; no draft is kept for it. Saving a new person does not open it.
- Two devices changing different follow-up fields both keep their change. For the same field the later one wins.
- A refused follow-up shows what the server holds; saving it again sends the device's values as new.

**Settled while building step 5:**

- A date range goes by camp date.
- Exam pending and not done count only people needing follow-up; examined, positive and negative count anyone with a result.
- The named list is per camp and holds everyone registered in it.
- District, taluka and PHC are filters on the camp list. Search by name or mobile needs internet; offline it searches the device.
- Another creator's people are fetched online and not kept on the device. Changes to them queue as usual.
- Reports count camp entries, not reader accounts.
- The names go on paper only through the Print button, which records it first.

## Left to the builder

Libraries for the service worker and on-device store, route and file layout, and visual design in
keeping with the current admin.

## Open, not blocking steps 1 to 3

- Tests list and whether each test needs its own result (Dr. Nirav).
- Whether the district government needs anything beyond the sample report's format.
- For Dr. Nirav, unchanged until he says otherwise: recent camps examined most women whatever
  their score, and the form's sex-specific questions are shown to everyone.

## Reports as WhatsApp text (added 2027-01-02)

- **Copy summary:** heading and counts, for a district only (with totals by taluka and PHC). The camp
  button was removed as redundant with the short report (user, 2027-01-02).
- **Copy full report:** camp only. The summary, then each person's name, screening date, VIA, breast
  and oral, as in the named list (chosen by the user). A blank exam reads Pending for someone who
  needs follow-up, and a dash otherwise.
- Each copy is recorded first, as a download of the same kind **(assumed)**. If the phone refuses the
  copy, the text is shown with a second Copy button.
- **Copy short report:** camp only, in the format camp staff write by hand (date, camp type, PHC,
  taluka, total, VIA, breast and oral examined, suspected). Suspected counts abnormal exams, Cervical
  being VIA **(assumed)**. Suspected oral is listed only when above 0. A men's camp has no VIA or
  Cervical line. The PAP smear and handover line is left to the sender (chosen by the user).
