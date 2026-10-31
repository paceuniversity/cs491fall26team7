# RePlate web app

RePlate is Team 7's React application for connecting surplus food from
businesses with recipients and volunteer delivery riders.

## Local setup

1. Install a current Node.js LTS release.
2. Run `npm ci` from this directory.
3. Copy `.env.example` to `.env.local`.
4. Add the team's six Firebase web-app values to `.env.local`.
5. Run `npm run dev`.

Do not commit `.env.local`; Git ignores it.

## Commands

- `npm run dev` — start the local Vite server
- `npm test` — run automated tests
- `npm run lint` — run ESLint
- `npm run build` — create the production bundle

## US03: automated eligibility verification

The MVP checks recipients against two fictional records in
`src/data/mockEligibilityRecords.js`:

- `RPL-1001`, Rivera, `1988-04-12` — verified for low-income and disability
- `RPL-1015`, Walker, `1980-06-23` — not eligible

Any record that cannot be matched is stored as `pending-review` for the future
US23 administrator workflow.

Only the result and eligibility categories are written to the signed-in
recipient's Firestore profile. The entered verification code, last name, and
date of birth are checked in memory and are not persisted.

These records are course-project test data. Never place real eligibility or
identity information in the client-side mock database.

## Firebase rules

`firestore.rules` limits user-profile reads to the account owner and
administrators and prevents users from changing their own role. Deploy it to
the team's Firebase project before treating eligibility data as protected:

```sh
firebase deploy --only firestore:rules
```
