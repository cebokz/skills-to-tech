# App Store submission - copy and paste

Everything App Store Connect asks for, in order. (The demo password is NOT
stored here - run `node server/scripts/make-review-account.js --new-password`
to make a new one.)

## Before every submission

1. Server deployed and up: `npx firebase-tools deploy --only functions:skillstotech`
2. `server/.env`: `RELAX_PROOF` is commented out, `REVIEW_EMAIL=appreview@umncube.co.za`
3. Demo account fresh: `node server/scripts/make-review-account.js`
4. Tested the build on a real iPhone (TestFlight): sign up, upload CV, save a job,
   upload proof, make + share a tailored CV, Settings, delete a test account.
5. `SUPPORT_EMAIL` and `OPERATOR_NAME` set in `server/.env` (shown on the policy pages).

## App information

- **Name:** Skills to Tech
- **Subtitle:** Your CV to a tech job
- **Category:** Primary: Business · Secondary: Education
- **Age rating:** answer "None" to every content question -> 4+
  (sign-up is for 16+, stated in the Terms)
- **Privacy Policy URL:** `<API URL>/account/legal/privacy`
- **Support URL:** `<API URL>/account/legal/support`
- **Terms (EULA):** add `<API URL>/account/legal/terms` as a custom licence agreement,
  or link it in the description.
- **Price:** Free. No in-app purchases.

## Description

> Skills to Tech turns your CV into a plan for a tech job.
>
> - Upload your CV and see your skills.
> - Get tech jobs in South Africa that match you, with how well you match.
> - See exactly which courses close the gap - mostly free - with a countdown.
> - Upload your certificate when you finish, and it goes on your CV.
> - Make a CV tailored to each job, in a clean, ATS-friendly format (PDF or Word).
> - Share it on WhatsApp, email or save it to your phone.
>
> Your CV is yours: we never sell your information, employer sharing is
> optional, and you can delete your account at any time in Settings.

**Keywords:** cv,resume,jobs,tech jobs,ats,careers,courses,upskill,south africa,job search

## App Review Information -> Notes (paste as is)

> Thank you for reviewing Skills to Tech.
>
> DEMO ACCOUNT: the account above already has a CV read, skills found and
> matching jobs, so every screen has content. Log in with it - you do not need
> to sign up. (Sign-up sends a 6-digit email code, then asks the user to accept
> the Terms and Conditions.)
>
> SUGGESTED PATH (3 minutes):
> 1. My CV tab: the user's CV in a standard ATS format. Share -> PDF/Word.
> 2. Jobs tab: matching jobs. Tap "Shortlist" on a job, then Save.
> 3. In progress tab: open the job. Tap "+ Add" on a recommended course,
>    then "Upload proof" - for this demo account ANY image or PDF is accepted
>    as a certificate (real users must upload a real certificate with their name).
> 4. "Make my CV" builds a CV tailored to that job; "Apply" opens the employer's advert.
> 5. Settings (gear icon on My CV): job emails, share CV with employers
>    (optional, opt-in), Privacy Policy, Terms, Help, Log out, and
>    Delete my account (in-app account deletion, guideline 5.1.1(v)).
>
> AI: before the first CV upload the app asks the user's permission to send the
> CV text to our AI provider (DeepSeek), as required by guideline 5.1.2(i). The
> demo account has already agreed. Withdraw: delete the CV or the account.
>
> JOB ADVERTS: listings are collected from public job advert pages. We show
> the title, employer, closing date and requirements, and link to the
> original advert; users apply on the employer's own site.
>
> EMPLOYER SHARING: off by default; offered as an optional tick box at sign-up
> and switchable in Settings. Every consent is recorded with a date.
>
> No payments, no ads, no tracking. The app is for iPhone only.

## App Privacy ("nutrition label")

Tracking: **No** (no data used to track, no ad networks, no IDFA).

| Data type | Collected | Linked to user | Purpose |
|---|---|---|---|
| Contact info: Name | Yes | Yes | App Functionality |
| Contact info: Email address | Yes | Yes | App Functionality |
| Contact info: Phone number (if on the CV) | Yes | Yes | App Functionality |
| User content: Photos | Yes (profile photo, photo of a CV) | Yes | App Functionality |
| User content: Other user content (CV, certificates, links) | Yes | Yes | App Functionality |
| Other data: Employment / education history (from the CV) | Yes | Yes | App Functionality |
| Identifiers: User ID | Yes | Yes | App Functionality |
| Diagnostics | No | | |
| Location, Contacts, Browsing, Purchases, Health, Financial | No | | |

Third parties to mention if asked: DeepSeek (AI processing, with consent),
Google Firebase (hosting/storage), employers (only if the user opts in).

## Screenshots (required: 6.9" iPhone, 1320 x 2868)

1. My CV (master CV)  2. Jobs with match %  3. In progress: courses + countdown
4. Tailored CV "for <role> at <company>"  5. Share sheet (PDF/Word)
Use the demo account so no real person's data appears.
