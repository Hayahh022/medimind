# MediMind

A medication reminder and health-tracking web app.

**Author:** Hayah Jamima, Jyothi Engineering College

## Project history
MediMind began as my Semester 4 software engineering project (March 2026). This version is a redesign with more features, including a prescription scanner. It was built with AI assistance.

## Features
- Medicine schedule, dose tracking and browser reminders with snooze
- Prescription scanner: OpenCV image clean-up and Tesseract.js OCR, run on the device; you confirm before anything is saved
- Symptom log, allergies, family contacts and emergency numbers
- Patient summary PDF in a clean blue, tabulated layout
- Warm storybook botanical design before and after login, in light and dark themes
- Red-green friendly, blue-yellow friendly and high contrast modes that recolour the interface and illustration
- Four text sizes; English, Hindi and Malayalam
- Data download and account deletion

## Built with
HTML, CSS, JavaScript, Supabase (login and database with row-level security), OpenCV.js, Tesseract.js, jsPDF.

## Setup
1. Create a Supabase project.
2. In the SQL Editor, run `supabase/schema.sql` (new projects need only this; the `migration_*.sql` files update older ones). For closed-browser push, also run `migration_push.sql`. To use **refill tracking and course length**, also run `migration_v7.sql`.
3. Put your project URL and publishable (anon) key in `config.js`. Never put the service role key there.
4. Host the folder on any HTTPS static host (this project uses GitHub Pages: Settings → Pages → deploy from the main branch), or run `python3 -m http.server` and open `http://localhost:8000`.

## Tests
`node eval/run.js` measures the prescription parser on a small set of made-up samples. `research/` holds the image pre-processing experiment.

## Limitations
- A demo, not a medical device. Use made-up data only.
- OCR can misread names and doses; always check them.
- Reminders may be late or stop when the browser is closed. Web Push code is in `supabase/functions/` but has not been deployed or tested.
- No independent security or legal review.

## License
MIT


## Settings, accessibility and offline use (v8)

- **Settings page**: text size (Small to Extra large), theme (Light, Dark, Same as device), colors (Standard, Red-green friendly, Blue-yellow friendly, High contrast), reduce motion, missed-dose time, language (English, Hindi, Malayalam), reminders and quiet hours. The choices that are not tied to one device (everything except "notifications on") are kept on the account: they are stored in the login profile's metadata, so **no SQL is needed**. Switch it off under *Privacy and consent*.
- **Languages**: add one by creating `lang-xx.js` (copy `lang-hi.js`), loading it before `i18n.js` in `index.html`, adding it to the `sw.js` file list, and adding an option to the `#lang` select and the Language buttons. The translations should be reviewed by native speakers.
- **Accessibility targets** (the current palettes have not been contrast-tested): WCAG 2.2 AA colors (4.5:1 text, 7:1 in High contrast), visible focus ring, skip link, headings take focus on each screen change, layout reflows at 200% zoom and 320 px wide, text size uses the browser's own font size as its base.
- **Offline**: `sw.js` keeps the app files so MediMind opens without a connection. `offline.js` keeps today's schedule and queues Taken/Undo taps, then sends them when the connection returns. Nothing from the database is cached by the service worker, and the saved copy is removed on sign-out.
- **Reminder timing**: while MediMind is open (even in a background tab) a timer fires at the dose time. With the app closed, browsers decide when a background worker may run; for delivery within a minute on a closed browser, deploy the optional push function (`supabase/functions/medimind-push`) on a one-minute schedule.

## Contacts (v9)
- **Family contacts** (Patient page): people your doctor can reach. They are included in the PDF summary.
- **Emergency numbers** (red Emergency button in the header, on every page): ambulance, fire, police, hospital. Big call buttons, add/edit/delete. Never included in the PDF.
- Both use the existing `emergency_contacts` table; the kind and note are stored inside the `name` column, so **no SQL migration is needed**. Older contacts count as family contacts.
- First sign-in adds the local numbers once (India: 108 ambulance, 101 fire, 100 police, 112 all-in-one). Add more countries in `COUNTRIES` in `emergency.js`.


## Security and privacy (v10)
See `docs/SECURITY.md` (status of every requirement and the one-time setup steps) and `docs/COMPLIANCE.md` (regulation checklist). Run `node scripts/release-check.mjs` before every release; It does not run automatically on GitHub Pages. New SQL: `supabase/migration_security.sql`, then run `tests/rls.sql`.
