# SideQuest release checklist

Release branch `release/verification` from `3760679`. Keep release and migration approval separate.

## Deployment configuration

- [ ] Confirm the exact web, Expo and Supabase environments. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `EXPO_PUBLIC_WEB_ORIGIN`. Use ignored environment files locally and the deployment secret store for hosted configuration.
- [ ] Check Auth site URL, web and `sidequest://auth/callback` redirects, session refresh, email confirmation, password recovery, sign-out and deletion with approved staging test accounts.
- [ ] Check hosted `sidequest-minute` scheduling, in-app alerts, push worker configuration, retries, and Android/iOS delivery receipts. Verify device registration with signed development builds.
- [ ] Review the pending event-date change with the product owner. Run a linked dry-run against the approved target and compare its output with the single expected migration before requesting separate approval to apply it. The December 1 migration is already recorded as applied.
- [ ] Run the release commands from an empty clone, wait for the PR checks, and retain the logs and seven-width browser evidence.

## Privacy, terms and stores

- [ ] Approve and publish privacy and terms pages and link them from the app and store listings. Reflect self-declared date of birth, approximate location, messaging, reporting, blocking, account deletion and retention in the published materials.
- [ ] Confirm age-policy wording, moderation ownership, user support and escalation, data retention and account deletion with the responsible owners.
- [ ] Verify iOS and Android bundle identifiers, version/build numbers, signed builds, distribution accounts, icons, store screenshots and descriptions, age ratings, privacy disclosures, support contact, and reviewer access instructions.

## Rollback and known limitations

- [ ] Record last known good web deployment and native build. Rehearse a staging client rollback and confirm old clients tolerate the additive database changes. Capture a restorable backup and rehearse restoring it to a separate project. Use an approved forward correction for schema or policy problems.
- [ ] Treat changes in event-date eligibility as product behavior. The account minimum remains 16 today. A qualified account may join a quest if it reaches the quest threshold by the Asia/Kolkata start date. DOB remains self-declared.
- [ ] Close the runtime gaps in the release verification results before promoting. Bundling, mock fixtures, embedded SQL and isolated PostgreSQL each verify different layers. Record actual runtime results for signed devices and hosted services.
