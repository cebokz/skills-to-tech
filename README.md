# Skills to Tech

*Build on What You Know.* Expo (SDK 58) app with Expo Router, plus a Node server
for auth, CV processing and the Baseline Intelligence Engine.

## Run it (development)

Two terminals:

```bash
# 1. Server (email codes, accounts, CV reading, baseline engine)
cd server
node index.js            # http://<laptop-ip>:4000

# 2. The app
npx expo start           # scan the QR with Expo Go
```

The app finds the server on the same laptop that serves it (port 4000), so the
phone and laptop must be on the same Wi-Fi. If Windows Firewall asks, allow Node
on private networks.

## What the user sees

| Where | What |
|---|---|
| Intro | Cinematic logo animation (`components/SplashIntro.js`) |
| Log in / sign up / forgot password | Email + 6-digit email code (`src/app/(auth)`) |
| **My CV** tab | No CV: upload (PDF, Word, text, photo). With CV: profile (photo, bio, work, education) |
| **Baseline** tab | "What do you already know?" - the skills baseline, or "Awaiting CV upload" |
| Settings | Log out, delete account |

## Baseline Intelligence Engine (`server/engine/`)

Answers one question: **what does this person already know how to do?**
*Extract conservatively. Validate rigorously. Develop purposefully.*

| Step | File | What happens |
|---|---|---|
| Ingest | `ingest.js` | PDF (PDF.js, OCR if scanned), DOCX, TXT, photos (OCR). Unreadable -> clear error, no baseline |
| Privacy | `redact.js` | Age/DOB, gender, race, religion, disability, ID numbers etc. removed before any AI call; contact details too for skills |
| Extract | `baseline.js` pass 1 | 4 evidence mechanisms (declared, activity, achievement, qualification), verbatim quotes + line + section |
| Verify | `baseline.js` | Every quote must exist in the CV text, or the evidence is dropped |
| Validate | `baseline.js` pass 2 | Independent AI review: unsupported, exaggerated, qualification/tool/trait, too broad, duplicate. May only narrow/lower/remove |
| Guard | `baseline.js` `guard()` | Rules enforced in code (qualification-only = requires confirmation; weak evidence = level not established; Expert/Advanced caps; never "Validated") |
| Save | `store.js` | Original file (Storage), text, profile, versioned baseline + one record per skill - separated; `wipeCv` deletes all |

The CV is processed in the background (`pipeline.js`); the app polls `/cv/status`
and shows the real steps.

Tests (real AI calls):

```bash
cd server
node scripts/baseline-acceptance.js   # the 9 acceptance tests from the spec
node scripts/e2e-test.js              # full upload -> baseline -> edits -> re-upload -> delete (server running)
node scripts/pdf-test.js              # text PDF + scanned PDF ingestion
node scripts/smoke-test.js            # auth flows (server running)
```

## Layout

```
src/
  app/
    _layout.js           intro + logged-in / logged-out switch
    (auth)/              login, signup, verify, forgot, new-password
    (app)/(tabs)/        index (My CV), baseline ("What do you already know?")
    (app)/settings.js    account
  components/
    TabBar.js            bottom ribbon (built for up to 5 tabs)
    cv/                  upload, reading progress, profile
    baseline/            skill detail + add-skill sheets
    ui.js, motion.js     shared building blocks
  lib/                   firebase, api, auth + CV/baseline state, plain-language labels
server/
  index.js               auth routes; mounts cv.js and baseline-routes.js
  engine/                Baseline Intelligence Engine (see above)
  .env, secrets/         keys - NOT committed
tools/make_brand_assets.py   cuts the logo into app assets
```

## Before store submission

- Host `server/` publicly over HTTPS (CV processing runs in the background, so
  use a host that keeps the process alive, e.g. a VM or Cloud Run with
  CPU always allocated) and build with `EXPO_PUBLIC_API_URL=https://...`.
- Set `ios.bundleIdentifier` and `android.package` in `app.json`.
- POPIA: CV text (redacted) is sent to DeepSeek for analysis - see the privacy
  note in the handover message; disclose it in the privacy policy.
