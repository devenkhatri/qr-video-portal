# Working on this repo

## Tests are part of every change
- Any change to app behaviour includes the matching test additions or updates in the same piece of work.
- Run `npm run check` (lint, tests, build) before calling work done or committing.
- When a test fails, fix the code, unless the behaviour was changed on purpose. Never delete, skip or
  weaken a test only to make it pass. State which expectations changed and why.
- A new file in `app/api/` or `lib/` must be listed in `tests/coverage-map.test.ts`. Prefer writing a test
  over marking it `skip:`.
- Tests must never touch real data: `tests/setup.ts` fakes Google Sheets and blocks the network. Keep it so.
- Screening questions, weights and bands are medical decisions. Confirm with the user before changing
  their expected values.
