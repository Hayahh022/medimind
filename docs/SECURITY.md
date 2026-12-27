# MediMind security and privacy: status and what you must do

Legend: DONE = built and tested here · SETUP = needs one action from you · OPEN = known gap.

| ID | What | Status | How |
|---|---|---|---|
| SEC-1 | Every API call authenticated; user ID from the verified session | DONE | The app only talks to the database through your signed-in session. It never sends a `user_id` (a scanner check fails the release if any code does); the database fills it from the login token. The signed-out ("anon") role has all table and function rights revoked. |
| SEC-2 | Row-level security everywhere; caregiver read access | DONE | `supabase/migration_security.sql`. Own rows only. Caregivers (table `caregiver_links`) get **read-only** access to medicines, dose logs, allergies, symptoms and profile, only while the link is active and unexpired; never emergency contacts. 54 automatic checks in `tests/rls.sql`. **No screen for sharing exists yet**; the database side is ready (`share_with_caregiver(email)`). |
| SEC-3 | UUID primary keys | DONE | All tables use `gen_random_uuid()`. Checked by the tests. |
| SEC-4 | Private prescription storage, signed URLs | DONE (database + helper) | Private `prescriptions` bucket, 5 MB limit, images/PDF only, `<user id>/<random>.ext` folders, 60-second signed links (`storage.js`). **No screen uses it yet**: the scanner still reads photos on the device and stores nothing. |
| SEC-5 | HTTPS, CSP, validation, escaping | PARTIAL | CSP and referrer policy are set by meta tags. GitHub Pages cannot set custom headers, so there is no frame-ancestors (clickjacking) protection. Turn on "Enforce HTTPS". |
| SEC-6 | Secrets only on the server | DONE | Only the public Supabase key is in `config.js` (made to be public; the data rules protect you). The service-role key and push keys exist only as Supabase function secrets. The cron secret is sent in a header, compared in constant time, never in a URL. The scanner fails the release if it finds another key. |
| SEC-7 | No health data in URLs, logs, analytics, errors; no trackers | DONE / note | Errors shown to people go through `friendly()`; the console only gets an error code. No analytics, no tracker code (scanned). URLs carry only a medicine ID for notification buttons (`?take=`, `?rf=`), removed right after use. **Note:** Google Fonts is loaded from Google and sees visitors' IP addresses. To remove it, download the three fonts into `assets/` and change the `<link>` in `index.html` (needs internet access I don't have here). |
| SEC-8 | OCR/AI providers must not train on data | DONE | Today no provider receives data (scanning is on-device). Privacy notice now states the rule for any future provider. |
| SEC-9 | Automated cross-user tests before every release | DONE / SETUP | `node scripts/release-check.mjs` (run it by hand before each push): static checks, 54 database tests, and the live test `tests/cross-user.mjs` (written, **not yet run against your project**, I have no access to it). |
| SEC-10 | Regulation review | OPEN (yours) | See `docs/COMPLIANCE.md`. |

## Do these once

1. **Supabase > SQL Editor:** run `supabase/migration_security.sql`, then paste `tests/rls.sql` and run it. It ends with a red message on purpose (that is how it undoes its own test data): every line must start with `PASS` and the last line must say `RESULT: ALL PASSED`.
2. **Supabase > Authentication:** turn on "Confirm email"; set a minimum password length of 10 or more and turn on leaked-password protection (needs a paid plan, if you don't see it); under URL Configuration set the Site URL to your GitHub Pages address and list only that address as a redirect.
3. **Live cross-user test:** create two throw-away accounts (e.g. `synthetic-a@example.test`, with made-up passwords) in Authentication > Users and confirm them. In your terminal, set the environment variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TEST_EMAIL_A`, `TEST_PASSWORD_A`, `TEST_EMAIL_B`, `TEST_PASSWORD_B`, and `REQUIRE_CROSS_USER_TESTS=1`. From then on the release check fails if either test fails. Never use real people's accounts.
4. **GitHub Pages:** under Settings > Pages, turn on "Enforce HTTPS".
5. **Third-party scripts:** `index.html` loads supabase-js from jsDelivr. Pin it with a hash: `curl -s <that URL> | openssl dgst -sha384 -binary | openssl base64 -A`, then add `integrity="sha384-…" crossorigin="anonymous"` to the tag (the service worker already fetches this file in a way that works with it). (I could not compute it offline.)
6. Keep the demo rule: made-up data only until `docs/COMPLIANCE.md` is worked through.

## Before each release
`node scripts/release-check.mjs`. Anything other than "Release checks passed." means stop.
