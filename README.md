# MediMind

A medication reminder and health-tracking web app.

**Author:** Hayah Jamima, Jyothi Engineering College

## Project history
MediMind began as my Semester 4 software engineering project (March 2026). This version is a redesign with more features, including a prescription scanner. It was built with AI assistance.

## Features
- Medicine schedule, dose tracking and browser reminders with snooze
- Prescription scanner: OpenCV image clean-up and Tesseract.js OCR, run on the device; you confirm before anything is saved
- Symptom log, allergies, emergency contacts and PDF health summary
- Light and dark themes, three text sizes
- Data download and account deletion

## Built with
HTML, CSS, JavaScript, Supabase (login and database with row-level security), OpenCV.js, Tesseract.js, jsPDF.

## Setup
1. Create a Supabase project.
2. In the SQL Editor, run `supabase/schema.sql` (new projects need only this; the `migration_*.sql` files update older ones). For closed-browser push, also run `migration_push.sql`.
3. Put your project URL and publishable (anon) key in `config.js`. Never put the service role key there.
4. Host the folder on any HTTPS static host (for example Netlify), or run `python3 -m http.server` and open `http://localhost:8000`.

## Tests
`node eval/run.js` measures the prescription parser on a small set of made-up samples. `research/` holds the image pre-processing experiment.

## Limitations
- A demo, not a medical device. Use made-up data only.
- OCR can misread names and doses; always check them.
- Reminders may be late or stop when the browser is closed. Web Push code is in `supabase/functions/` but has not been deployed or tested.
- No independent security or legal review.

## License
MIT
