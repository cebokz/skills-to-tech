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
- **Category:** Primary: Business · Secondary: Lifestyle
- **Age rating:** answer "None" to every content question -> 4+
  (sign-up is for 16+, stated in the Terms)
- **Privacy Policy URL:** `<API URL>/account/legal/privacy`
- **Support URL:** `<API URL>/account/legal/support`
- **Terms (EULA):** add `<API URL>/account/legal/terms` as a custom licence agreement,
  or link it in the description.
- **Price:** Free. No in-app purchases.

## What's New in This Version (1.1.0)

> - Free tech certificates: official certificates you can get at no cost, updated every week.
> - Compete and win: earn points for every course, badge and certificate you finish. One winner every competition.
> - Jobs made clearer: see how close you are to each job and the exact courses that close the gap.
> - Full job details before you apply, and Apply takes you straight to the employer's advert.
> - Share any job or challenge a friend with a ready-made poster.
> - Upload your certificate and it is checked and added to your CV.

## Description

> Skills to Tech turns your CV into a plan for a tech job.
>
> - Upload your CV and see your skills.
> - Get tech jobs in South Africa that match you, and see how close you are to each one.
> - See exactly which courses close the gap, mostly free.
> - Get official tech certificates at no cost.
> - Upload your certificate when you finish, and it goes on your CV.
> - Join the competition: earn points for every course and certificate and win prizes.
> - Make a CV tailored to each job, in a clean, ATS-friendly format (PDF or Word).
> - Share jobs and your CV on WhatsApp, email or social media.
>
> Your CV is yours: employer sharing is optional, and you can delete your account at any time in Settings.

**Keywords:** cv,resume,jobs,tech jobs,ats,careers,courses,certificates,upskill,south africa

## App Review Information -> Notes (paste as is)

> Thank you for reviewing Skills to Tech.
>
> DEMO ACCOUNT: the account above already has a CV, skills and matching jobs, so every screen has content. Please log in with it; you do not need to sign up.
>
> SUGGESTED PATH (3 minutes):
> 1. Jobs: matching jobs with how close the user is. Tap the arrow on a job to read the full job details. "Apply now" opens the employer's own advert.
> 2. Tap the arrow next to a course to see what it covers, then "Add to my stack".
> 3. In progress: open the course and tap "Upload my certificate". For this demo account any image or PDF is accepted (real users must upload a real certificate with their name, which is checked before it is accepted).
> 4. Free certs: official certificates that cost nothing, with links to the provider.
> 5. Competition (Leaderboard): users earn points for finished courses and checked certificates. Joining is optional and users can leave at any time. "Watch a live demo" shows how the board moves.
> 6. Share: the share icon on a job makes a poster with a link to the app.
> 7. Settings (gear icon on My CV): privacy policy, terms, job emails, optional sharing with employers, log out and Delete my account (guideline 5.1.1(v)).
>
> AI: before the first CV upload the app asks the user's permission to send CV and certificate text to a third-party AI service, as described in the privacy policy (guideline 5.1.2(i)). The demo account has already agreed.
>
> No payments, no in-app purchases, no ads, no tracking.
>
> COMPETITION (guideline 5.3): free to enter, no purchase needed. It is run and paid only by UMNCUBE (PTY) LTD; the official rules are on the Leaderboard screen and state that Apple is not a sponsor or involved in any way. Points come only from learning (courses and checked certificates), never from payments.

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
