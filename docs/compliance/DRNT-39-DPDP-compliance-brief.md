# DPDP Act 2023: applicability and implementation brief

**Ticket:** DRNT-39
**Project:** QR Video Portal (Dr. Nirav Trivedi oncology awareness programme)
**Prepared:** 2026-12-17
**Status:** Draft for client review. This is a technical reading of the code against the Act. It is not legal advice. Wording and rules must be confirmed with legal counsel.

---

## 1. Summary

The Digital Personal Data Protection Act 2023 (DPDP Act) applies to this portal. It collects personal data of people in India, includes health-related screening results, and sends WhatsApp messages. The programme owner is the **Data Fiduciary**. Each registered person is a **Data Principal**. MSG91, Google, Supabase and Vercel act as **Data Processors**.

The portal already has a WhatsApp consent flow with STOP/START handling and a short privacy line. It does not yet meet the Act's requirements for notice, explicit consent at registration, erasure, retention limits or children's data.

## 2. Why the Act applies

| Point | Evidence in the project |
|---|---|
| Digital personal data is processed in India | Registration collects name, age, gender, mobile, email, country, state, district, user type (`app/api/register/route.ts`) |
| Health-related data | Self-screening saves a score and risk band per person (`lib/screeningSheet.ts`) |
| Messaging | WhatsApp messages sent through MSG91 (`lib/whatsapp/`) |
| Third-party storage | Google Sheets (main store), Supabase (WhatsApp sends, API usage), Vercel hosting |
| Browser storage | Cookies hold name, mobile, user ID and role for one year |
| No exemption | The personal/domestic-use and self-published-data exemptions do not fit a public health-education programme |

## 3. What is already in place

- WhatsApp consent flow, with language choice, confirm/other-number steps, and STOP, START and RESUME handling.
- A short privacy line at registration in English, Hindi and Gujarati (`lib/registrationStrings.ts`). It covers the mobile number's use for identity and WhatsApp messages, and says information is used only for educational statistics.
- No password or OTP is stored.

## 4. Gaps and required work

### 4.1 Notice (Act s.5)
Current text covers only the mobile number. Required: an itemised plain-language notice shown at or before collection, stating the data collected, each purpose, how to withdraw consent, how to exercise rights, and how to complain to the Data Protection Board. Provide in English, Hindi and Gujarati (the Act expects availability in the languages of the Eighth Schedule where requested).

### 4.2 Consent (s.6)
There is no explicit tick-box at registration. Required: a clear affirmative action, unticked by default, separate for each purpose:
1. Registration and use of profile data.
2. WhatsApp educational messages.
3. Screening answers and health-related results.

Store the consent version and timestamp. Withdrawing consent must be as easy as giving it. The existing STOP flow covers WhatsApp only. Extend it to the other purposes.

### 4.3 Health data
Screening score and band are not named in any notice or consent. Add them. Note: the Act does not create a separate sensitive-data class, but health data raises the risk of harm and the expected standard of care. Screening questions, weights and bands are medical decisions. Do not change them as part of this work.

### 4.4 Right to correction and erasure (s.12)
No way for a person to ask for deletion or correction. Required: a request path (self-service form or an admin tool with an audit trail). Deletion must cover Google Sheets rows, Supabase records (`whatsapp_sends`), cookies on the device, and instructions to processors where they hold copies.

### 4.5 Retention (s.8)
No retention period, no purge. Required: define a period per data type, delete data when the purpose is served or consent is withdrawn, and document it. Decide whether anonymised statistics may be kept.

### 4.6 Children (s.9)
`age` is collected. Under-18s are children under the Act. Required for children: verifiable parental or guardian consent, and no tracking, behavioural monitoring or targeted advertising directed at them. Decide:
- **Option A:** block registration under 18 (simple; excludes minors from the programme).
- **Option B:** add a parental-consent step (more build, higher verification burden).

### 4.7 Security safeguards and breach process (s.8)
Required: reasonable security safeguards, and notification of the Data Protection Board and affected people on a personal data breach. Review: access to the Google Sheet (service account scope, sharing), admin login, Supabase RLS and keys, logging of personal data (for example, WhatsApp webhook logs). Write a short breach-response procedure.

### 4.8 Grievance redressal (s.13)
Publish a contact (name or designation and email) to receive complaints, with a response time.

### 4.9 Processors
Confirm written data-processing terms with MSG91, Google, Supabase and Vercel. Confirm where data is stored and any cross-border transfer.

## 5. Proposed implementation (engineering)

1. **Notice and consent copy:** new strings in `lib/registrationStrings.ts` for en/hi/gu. Text must be approved by the client first.
2. **Registration form:** unticked consent checkboxes per purpose in `components/RegistrationForm.tsx`. Block submit until the required ones are ticked.
3. **Consent record:** add consent version and timestamp columns to the registrations tab, written by `app/api/register/route.ts`. Check the Sheet layout before adding columns.
4. **Minor rule:** enforce in the form and on the server in the register route, per the decision in section 6.
5. **Erasure/correction:** admin tool plus a user-facing request path. New files in `app/api/` or `lib/` must be listed in `tests/coverage-map.test.ts`.
6. **Retention job:** scheduled purge using Vercel Schedules, with a dry-run mode.
7. **Withdrawal:** extend STOP handling so a withdrawal updates the stored consent state.
8. **Privacy page:** a public page with the full notice, rights and grievance contact.
9. **Tests:** each step ships with tests in the same change; `npm run check` must pass. Tests must not touch real data.

Suggested order: notice and consent (4.1-4.3) first, then minors (4.6), then erasure and retention (4.4-4.5), then the process items (4.7-4.9).

## 6. Decisions needed from the client

| # | Decision | Owner |
|---|---|---|
| 1 | Approved notice and consent wording in English, Hindi, Gujarati | Dr. Nirav Trivedi / legal |
| 2 | Minors: block under 18, or build parental consent | Dr. Nirav Trivedi |
| 3 | Retention period per data type | Dr. Nirav Trivedi / legal |
| 4 | Grievance officer name and contact, response time | Dr. Nirav Trivedi |
| 5 | Existing users: re-collect consent, or notify and allow withdrawal | Dr. Nirav Trivedi / legal |

## 7. Risks of not complying

The Act provides for penalties set by the Data Protection Board. The Schedule sets the maximum at up to INR 250 crore for failure to take reasonable security safeguards, and up to INR 200 crore for failure to notify a breach or to meet children's obligations. These are maximums. Confirm current figures with counsel.

## 8. Open points to verify

- The DPDP Rules and their phased commencement dates: confirm the dates that now apply to this programme.
- Whether the programme is a Significant Data Fiduciary (unlikely at this scale; the Government notifies this).
- Exact Sheet columns holding personal data. Not fully audited in this review.
- This review looked at the registration, screening and WhatsApp paths. Other routes were not audited line by line.
