# Regulation review checklist (SEC-10)

I am not a lawyer; this is a starting list for you and a qualified adviser. **Until it is complete, use only made-up or consented data** (the demo banner already says so).

Health data is "special category" or "sensitive" nearly everywhere, so the bar is higher than for an ordinary app.

## India: Digital Personal Data Protection Act 2023 (most relevant for you)
- The Act's Rules were notified in November 2025 with the main duties phased in over about 18 months, i.e. around May 2027. Confirm the exact dates before launch.
- Notice and consent: clear, itemised, withdrawable, in plain language (the app has a consent step and Hindi/Malayalam; have the notice itself translated and checked).
- Rights: access, correction, erasure, grievance contact. Already covered: download my data, delete my account. **Add:** a named grievance contact (the notice currently says "GitHub").
- Children: verifiable parental consent is required for under-18s; the app is 18+ only and asks to confirm.
- Security safeguards and breach reporting to the Board and affected people: write an incident plan (who, how, how fast).
- Retention: erase when no longer needed; decide what happens to inactive accounts.

## EU/UK GDPR (applies if anyone in the EU/UK can use it)
- Health data (Art. 9) needs **explicit consent** or another listed ground. Keep the consent record (already stored with a timestamp).
- Data Protection Impact Assessment (DPIA) is normally required for large-scale health data.
- Processors: sign Data Processing Agreements with Supabase and Netlify; list them in the notice (done); check transfer rules for data stored outside the EU.
- Breach notice to the regulator within 72 hours; keep a record of processing.
- Remove Google Fonts (or self-host) to avoid an IP transfer without a legal basis.

## HIPAA (USA)
- Applies to "covered entities" (providers, insurers) and their "business associates", **not automatically to a consumer app** a person uses on their own. It would apply if you serve clinics or insurers or handle data for them. Decide your position first.
- If it applies: sign a Business Associate Agreement with every vendor holding the data, use a hosting plan that offers one (Supabase's HIPAA support is a paid add-on; check current terms), add audit logging and access reviews, and do a formal risk analysis.

## Also check
- Medical-device rules: the app must stay a reminder tool and not diagnose or advise (the safety banner only points to emergency numbers). Any dosing advice or interaction checking could change its classification.
- Push notifications show medicine names on a lock screen: offer a "hide names" option before real users.
- App-store and Google Play health-app policies, if you publish there.

## Before onboarding real users: gate list
1. Legal review done and notice updated. 2. DPAs signed. 3. Region chosen for the database. 4. Incident plan written. 5. Grievance contact published. 6. Penetration test or independent review of `tests/` results. 7. `REQUIRE_CROSS_USER_TESTS=1` live in Netlify and passing.
