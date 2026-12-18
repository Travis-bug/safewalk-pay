# SafeWalk Shifts & Pay (private view)

A password-locked, view-only copy of my SafeWalk shifts and pay. The page content is encrypted; it only opens with the password.

`build/build.mjs` rebuilds `index.html` from an export of the app's data and locks it with [StatiCrypt](https://github.com/robinmoisson/staticrypt).

## Cheque Day (budget)

`budget/index.html` is a password-locked copy of the Cheque Day budget page (same password as the shifts page). It shows how each cheque splits across RBC ION Visa, KOHO and BMO Savings.

- `build/budget-expected.mjs` works out the expected take-home for the next cheques from the shifts export.
- `build/budget-build.mjs` rebuilds `budget/index.html` from an export of the budget app's data and locks it.
- `build/budget-sync.mjs` reads edits saved from the budget page (`budget-edits.json`, encrypted).

## Yuki's Budget

`yuki/index.html` is a password-locked copy of the Yuki's Budget app (its own password, not the one above). Yuki types everything in herself: shifts, deposits, spending, bills and cards. Nothing is read from email or other apps.

- `yuki/src/app.html` is the app's page source (the same HTML as the Claude artifact). It has a `<!--SNAPSHOT-->` marker where the build puts the data.
- `build/yuki-build.mjs` rebuilds `yuki/index.html` from that source and an export of the app's data, and locks it. It skips the rebuild when nothing changed (`yuki/.build-hash`).
- `build/yuki-sync.mjs` reads edits saved from the locked page (`yuki-edits.json`, encrypted) so they can be copied into the app. Only Yuki's own settings and her five lists (shifts, cheques, bills, expenses, extras) are accepted.
- Editing on the locked page needs a GitHub key with write access to this repo on that device; without one it is view-only.
