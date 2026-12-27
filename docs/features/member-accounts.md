# Run + Lift member accounts

For production see [email and password](member-password.md) and [Google sign-in](google-signin.md). The steps below describe the separate email OTP rollout. Do not reapply the original private installation over the newer Google migration.

This change adds email sign-in, private member profiles, event history, group applications and independent online access. The website stays in Romanian. The existing admin sign-in and event editor remain in place.

## Member and organizer workflow

| Location | What happens |
| --- | --- |
| `/cont` | Enter an email address and a one-time code. Edit first name, last name and an optional training goal. Sign out on shared devices. |
| `/inscriere` and the event form | Registration and waitlisting work as before. By default, after the event accepts the form, a signed-out visitor gets a separate account code. They can also choose guest registration. A code failure does not cancel the event submission. |
| `/cont?grup=1` | Submit a request with the profile. Approval unlocks the next 14 days of scheduled web sessions. Rejected members can reapply. |
| `/admin#conturi` | In **Antrenamente → Conturi**, search accounts, filter requests, review event activity, confirm or withdraw group access and switch online access on or off independently. |
| `/antrenamente-online` | Authorized athletes follow the published HYROX program, choose a start date, record completion, effort and notes, and see their progress. |
| `/admin#program-online` | In **Site → Program online**, use the HYROX editor and preview to publish the shared online program. Event management stays under **Evenimente**. |

Event history uses the verified mailbox and shows only edition and registration status. Names, birth dates, phone numbers and cancellation links from historical registrations stay out of this lookup. Using one family mailbox means the history is shared by anyone who controls that mailbox. Register with a personal address.

Group approval grants the web schedule. Telegram invitations, the bot, and the existing trial workflow remain separate. Each online approval unlocks the same published program. Organizers see completed workout counts. Private notes stay with the athlete. There are no billing triggers.

A saved session belongs to the athlete, the published content version and day number. Changing the calendar start moves the dates and keeps the entries. Publishing different content starts a new progress count. Recent history in the profile includes up to 200 entries across versions. Disabling online access hides this history and blocks new writes. Re-enabling restores access. Old browser-only notes are left on their original device because their owner cannot be verified.

## Release sequence

1. Start with an isolated staging copy. Review the other applications using this Supabase project and confirm how the old gym clients access member and payment records. The repository snapshot includes policies allowing every authenticated user to read and change both tables. The activation migration stops before changing anything if either shared table still grants any direct read or write privileges to authenticated or anonymous clients. Coordinate removal of the four permissive policies and those grants with the owner of the gym application. Older clients relying on these grants must switch to an authorized path before rollout. Review any additional exposed tables, grants, functions and Auth hooks in the actual project that are outside the snapshots.
2. Check the existing Run + Lift migrations in `MIGRATIONS.md`, including the group pages, online training and HYROX program migrations. Apply `supabase/sql/supabase-migration-member-accounts.sql` after them and before enabling signups. This first step installs private tables and functions with client access revoked. The legacy reader stays available. Preserve a database backup and keep the private access rules in place during rollback.
3. In Supabase Auth, enable email signups and confirmation. Set **both** the Magic Link or OTP and Confirm Sign Up templates to show the numeric code. Use a code length of 6 to 10 digits. The interface does not handle magic links. Review template impact on any other app sharing this Auth tenant. See [Supabase email codes](https://supabase.com/docs/guides/auth/auth-email-passwordless).

   Example message for both templates

   ```html
   <h2>Run + Lift</h2>
   <p>Codul tău de conectare este <strong>{{ .Token }}</strong>.</p>
   <p>Nu transmite codul nimănui. Dacă nu ai cerut un cod, ignoră mesajul.</p>
   ```

4. Configure [SMTP delivery](https://supabase.com/docs/guides/auth/auth-smtp), sender domain and sending limits for the expected signup volume. Run + Lift event confirmations and Auth codes are separate messages. Configure [Cloudflare Turnstile in Supabase Auth](https://supabase.com/docs/guides/auth/auth-captcha) with the secret matching the web application's public `VITE_TURNSTILE_SITE_KEY`. Keep the secret out of the frontend. Confirm the staging build targets staging in the backend configuration and CSP. The repository defaults to the shared backend.
5. Check the old gym app also enforces staff authorization server-side for every protected action. A valid email session alone cannot be accepted as staff identity. Once the shared permissions are safe, run `supabase/sql/supabase-migration-member-activation.sql` in staging. This second step removes the old public reader and grants access to the checked RPCs. Enable `VITE_MEMBER_ACCOUNTS=true` for the isolated staging build. Test first-time and returning users with separate test mailboxes. Confirm that a wrong or expired code never opens a profile. Check guest registration, waiting list, sign-out, independent grants, and revocation while a workout is open. Confirm that one user's notes and the old gym payment and member tables are inaccessible to another user. Verify the Telegram bot and existing admin actions with test data.
6. After staging checks and release authorization, coordinate the production activation migration, Auth configuration and the website deployment. Only then set `VITE_MEMBER_ACCOUNTS=true` in Vercel and rebuild. Leaving the variable unset keeps the existing site intact before activation. Regenerate repository database snapshots and remove the applied migration from the pending test list according to the repository migration process. To pause rollout, stop new signups and keep restricted data private. Restoring the old public reader would expose the program again.

## Local checks

Use Node 24 at the repository root. The automated tests use isolated PostgreSQL fixtures and mocked browser requests. Live email delivery, hosted Auth settings and production database grants require separate staging checks.

```sh
npm ci
npm run lint
npm run lint:arch
npm run deadcode
npm run typecheck:tests
npm run test:coverage
VITE_MEMBER_ACCOUNTS=true npm run build
VITE_MEMBER_ACCOUNTS=true npm run test:e2e:preview
```
