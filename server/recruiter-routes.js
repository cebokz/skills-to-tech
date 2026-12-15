/**
 * Recruiter dashboard API (owner 2026-12-13: "a dashboard where recruiters can
 * come and find candidates by running searches"; "make it work as well as
 * CareerJunction's / PNet's"). Page: hosting/recruiters/.
 *
 * WHO: invite-only. A recruiter is a Firebase Auth user with the custom claim
 * { recruiter: true } AND an active recruiters/{uid} doc - both set by
 * scripts/make-recruiter.js. Revoking flips the doc, which takes effect on the
 * next request (claims alone can live for up to an hour).
 *
 * WHAT (privacy policy section 6, share wording 2026-12-05): only users with
 * shareWithEmployers == true, checked live on every request, so turning it off
 * in Settings hides them at once. Only the consented fields are shared: CV,
 * name, email, skills and finished courses.
 *   - Search results are a PREVIEW: first name + surname initial, headline,
 *     town, years, skills, job titles, qualifications, finished courses, the
 *     kinds of jobs they are going for, and a snippet of the CV showing why
 *     they matched. Snippets and the search index are REDACTED (emails, phone
 *     and ID numbers, links, surname), so contact details never leak there.
 *   - The full CV + email (and the Word download) only come after /reveal,
 *     which is logged in recruiterViews (who, whom, when) and capped per
 *     recruiter per day, so nobody can bulk-download the pool.
 *
 * SEARCH (like the job boards' CV search):
 *   q          keywords, AND by default; "exact phrase"; a OR b; -exclude.
 *              Searches headline, job titles, skills, qualifications, courses,
 *              jobs they are going for AND the full CV text.
 *   skills     comma list - every one required
 *   location   town / province (CV location, or where their saved jobs are)
 *   minYears   years of experience
 *   education  minimum level: matric | diploma | degree | postgrad
 *   active     used the app in the last N days
 *   sort       relevance (default) | active | experience | newest | learning
 *
 * LEARNING (learningOf): courses in progress / finished (+ certificates), how
 * ready they are for each job they're working towards, how often they finish
 * courses, and their direction. A summary rides on search results; the full
 * story is on the shortlist and the opened CV.
 *   PRIVACY NOTE: the share wording of 2026-12-05 names "finished courses";
 *   in-progress courses, job readiness and direction go further - update the
 *   policy wording (and SHARE_WORDING_VERSION) before this goes live.
 *   page       20 per page
 *
 * Mounted at /recruiters/api (index.js), also on the share site via a hosting
 * rewrite (firebase.json), so the page and API share an origin (no CORS).
 *   GET    /me                          -> { name, company, revealsLeftToday, shortlisted }
 *   GET    /candidates?...              -> { total, pool, page, pages, candidates: [preview] }
 *   POST   /candidates/:id/reveal       -> { candidate: full CV + email }
 *   GET    /candidates/:id/cv.docx      -> { fileName, data: base64 }   (after reveal)
 *   GET    /shortlist                   -> { candidates: [preview + note + learning] }
 *   GET    /learners                    -> { candidates: [...] } everyone sharing who is doing courses
 *   /match/...                          AI job matching with Claude (recruiter-match.js)
 *   /wallet/...                         tokens for AI deep searches (recruiter-wallet.js)
 *   PUT    /shortlist/:id  { note }     -> { ok }
 *   DELETE /shortlist/:id               -> { ok }
 */
const express = require('express');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { Packer } = require('docx');
const { HttpError } = require('./http');
const store = require('./engine/store');

const router = express.Router();
const db = () => getFirestore();

// Silent safety limit (owner 2026-12-13: no visible "CV opens left" counter). Normal use never
// gets near it; it stops a stolen recruiter login from bulk-downloading members' contact details.
const REVEALS_PER_DAY = Number(process.env.RECRUITER_REVEALS_PER_DAY || 300);
const PAGE_SIZE = 20;
const CACHE_TTL_MS = 5 * 60e3; // enriched profiles are cached briefly; consent is NOT (checked live)

// ------------------------------------------------------------- auth ------
// LOCAL TESTING ONLY: RECRUITER_DEV_NOAUTH=1 skips sign-in, but never in the
// cloud (K_SERVICE is set there) and only for requests from this computer.
// Dev mode writes nothing to Firestore (no view log, shortlist kept in memory).
const devNoAuth = (req) =>
  process.env.RECRUITER_DEV_NOAUTH === '1' && !process.env.K_SERVICE && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');

const recruiterOnly = (fn) => async (req, res) => {
  try {
    if (devNoAuth(req)) {
      req.uid = 'local-dev';
      req.recruiter = { name: 'Local test', company: 'Dev mode', role: 'manager' };
      req.team = 'dev';
      req.isManager = true;
      req.dev = true;
      return await fn(req, res);
    }
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    let decoded;
    try {
      decoded = await getAuth().verifyIdToken(token);
    } catch {
      throw new HttpError(401, 'Please sign in again.');
    }
    const doc = decoded.recruiter === true ? await db().doc(`recruiters/${decoded.uid}`).get() : null;
    if (!doc?.exists || doc.get('active') === false) throw new HttpError(403, 'This account does not have recruiter access.');
    req.uid = decoded.uid;
    req.recruiter = doc.data();
    // TEAMS (owner 2026-12-13: "if 10 people work in a team the manager sees who is running the search"):
    // recruiters of the same company are one team; managers see the whole team's searches (read-only).
    req.team = req.recruiter.teamId || teamSlug(req.recruiter.company) || req.uid;
    req.isManager = req.recruiter.role === 'manager';
    await fn(req, res);
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};

// ------------------------------------------------------------ helpers ------
// ------------------------------------------------------- search options ------
// Owner 2026-12-13: "we need more searching options". Only data we hold for everyone.
// Deliberately NO filters on gender, age, race or disability (employment equity: unfair discrimination).
const PROVINCES = ['Gauteng', 'Western Cape', 'KwaZulu-Natal', 'Eastern Cape', 'Free State', 'Limpopo', 'Mpumalanga', 'North West', 'Northern Cape'];
const CITY_PROVINCE = {
  gauteng: ['johannesburg', 'joburg', 'jhb', 'pretoria', 'tshwane', 'sandton', 'midrand', 'soweto', 'centurion', 'germiston', 'kempton park', 'randburg', 'roodepoort', 'benoni', 'boksburg', 'alberton', 'springs', 'vereeniging', 'vanderbijlpark', 'krugersdorp', 'carletonville', 'crystal park', 'northriding', 'north riding', 'fourways', 'rosebank', 'bryanston', 'ekurhuleni', 'edenvale', 'tembisa', 'kathlehong', 'mamelodi', 'soshanguve'],
  'western cape': ['cape town', 'stellenbosch', 'paarl', 'bellville', 'george', 'worcester', 'somerset west', 'khayelitsha', 'mitchells plain', 'durbanville'],
  'kwazulu-natal': ['durban', 'pietermaritzburg', 'umhlanga', 'richards bay', 'newcastle', 'ballito', 'pinetown', 'umlazi'],
  'eastern cape': ['east london', 'gqeberha', 'port elizabeth', 'mthatha', 'makhanda', 'grahamstown', 'queenstown', 'komani'],
  'free state': ['bloemfontein', 'welkom', 'bethlehem', 'sasolburg'],
  limpopo: ['polokwane', 'tzaneen', 'thohoyandou', 'mokopane', 'lephalale'],
  mpumalanga: ['mbombela', 'nelspruit', 'emalahleni', 'witbank', 'middelburg', 'secunda'],
  'north west': ['rustenburg', 'mahikeng', 'mafikeng', 'potchefstroom', 'klerksdorp', 'brits'],
  'northern cape': ['kimberley', 'upington', 'springbok'],
};
function provinceOf(text) {
  const t = String(text || '').toLowerCase();
  const named = PROVINCES.find((pv) => t.includes(pv.toLowerCase()) || (pv === 'KwaZulu-Natal' && /kzn|kwazulu/.test(t)));
  if (named) return named;
  const hit = Object.entries(CITY_PROVINCE).find(([, towns]) => towns.some((c) => t.includes(c)));
  return hit ? PROVINCES.find((pv) => pv.toLowerCase() === hit[0]) : null;
}
const LANGUAGES = ['English', 'Afrikaans', 'isiZulu', 'isiXhosa', 'Sesotho', 'Setswana', 'Sepedi', 'Xitsonga', 'siSwati', 'Tshivenda', 'isiNdebele', 'Portuguese', 'French', 'Swahili', 'Shona'];
const LANG_ALIASES = { isizulu: ['zulu'], isixhosa: ['xhosa'], sesotho: ['sotho', 'southern sotho'], setswana: ['tswana'], sepedi: ['pedi', 'northern sotho'], xitsonga: ['tsonga'], siswati: ['swati', 'swazi'], tshivenda: ['venda'], isindebele: ['ndebele'] };
const speaks = (langs, want) => {
  const w = want.toLowerCase();
  const names = [w, ...(LANG_ALIASES[w] || [])];
  return langs.some((l) => names.some((n) => String(l).toLowerCase().includes(n)));
};
const LICENCE = /driver'?s?\s+licen[cs]e|driving licen[cs]e|\bcode\s*(8|10|14|b|eb|c1)\b|\bprdp\b|own transport/i;

const teamSlug = (company) => String(company || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
/** Everyone in the recruiter's team: uid -> name (the manager's view labels each search with its owner). */
async function teamMembers(req) {
  if (req.dev) return new Map([[req.uid, req.recruiter.name]]);
  const snap = await db().collection('recruiters').where('teamId', '==', req.team).get();
  const m = new Map(snap.docs.map((d) => [d.id, d.get('name') || d.get('email') || 'Recruiter']));
  m.set(req.uid, req.recruiter.name || 'You');
  return m;
}
const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[‘’`']/g, '').replace(/[^a-z0-9+#.]+/g, ' ').replace(/\.(?=\s|$)/g, '').trim()} `;
const initial = (s) => (String(s || '').trim()[0] || '').toUpperCase();
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // Africa/Johannesburg
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Strip contact details and identifiers from CV text (index + snippets). */
function redact(text, lastName) {
  let t = String(text || '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b(https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/\b(linkedin|github)\.com\/\S*/gi, '[link]')
    .replace(/\b\d{13}\b/g, '[id number]')
    .replace(/(\+?\d[\d\s()-]{7,}\d)/g, (m) => (m.replace(/\D/g, '').length >= 9 ? '[phone]' : m));
  if (lastName && lastName.length > 1) t = t.replace(new RegExp(`\\b${escRe(lastName)}\\b`, 'gi'), `${initial(lastName)}.`);
  return t;
}

const EDU = [
  [4, /\b(master|masters|mba|msc|mcom|honours|honors|hons|phd|doctor|postgrad|post graduate|pgdip|pgce)\b/],
  [3, /\b(bachelor|degree|bsc|bcom|b com|ba|beng|btech|b tech|llb|bed|bacc)\b/],
  [2, /\b(diploma|higher certificate|national certificate|nqf ?[4-7]|n[4-6]|ndip|advanced certificate)\b/],
  [1, /\b(matric|grade 12|nsc|senior certificate)\b/],
];
const EDU_LEVEL = { matric: 1, diploma: 2, degree: 3, postgrad: 4 };
const EDU_NAME = ['', 'Matric', 'Diploma / certificate', 'Degree', 'Postgraduate'];
const eduLevel = (quals) => Math.max(0, ...quals.map((q) => EDU.find(([, re]) => re.test(norm(q)))?.[0] || 0));

/**
 * Parse a job-board style query: words are ANDed, "phrases" stay together,
 * a OR b makes alternatives, -word excludes.
 */
function parseQuery(q) {
  const clauses = [];
  const exclude = [];
  let joinNext = false;
  for (const m of String(q || '').slice(0, 300).matchAll(/(-?)"([^"]+)"|(\S+)/g)) {
    const neg = m[1] === '-' || (m[3] || '').startsWith('-');
    const raw = m[2] ?? (m[3] || '').replace(/^-/, '');
    if (!m[2] && /^(or|\|)$/i.test(raw)) {
      joinNext = clauses.length > 0;
      continue;
    }
    if (!m[2] && /^and$/i.test(raw)) continue;
    const term = norm(raw).trim();
    if (!term || term.length < 2) continue;
    if (neg) exclude.push(term);
    else if (joinNext) clauses[clauses.length - 1].push(term);
    else clauses.push([term]);
    joinNext = false;
  }
  return { clauses: clauses.slice(0, 12), exclude: exclude.slice(0, 8) };
}
// whole-word match on normalised text (" sql " is not inside " mysql ")
const has = (text, term) => text.includes(` ${term} `) || (term.length > 3 && text.includes(` ${term}`));

// ------------------------------------------------------- candidates ------
/** Users who said yes to sharing - read live, never cached. */
async function optedIn() {
  return (await db().collection('users').where('shareWithEmployers', '==', true).get()).docs;
}

const cache = new Map(); // uid -> { at, data }
async function enrich(userDoc, opts) {
  const fresh = opts?.fresh === true; // indexer: skip the 5-minute cache (map() passes a number here - ignored)
  const uid = userDoc.id;
  const hit = cache.get(uid);
  if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const [cv, baseline, plans, text, authUser, opps] = await Promise.all([
    store.getProfile(uid),
    store.getBaseline(uid),
    db().collection('jobPlans').where('uid', '==', uid).get(),
    db().doc(`cvText/${uid}`).get(),
    getAuth().getUser(uid).catch(() => null),
    db().doc(`opportunities/${uid}`).get(),
  ]);
  const p = cv?.profile;
  if (!p) return null; // no CV yet - nothing to show a recruiter
  const u = userDoc.data();
  const skills = (baseline?.skills || [])
    .filter((s) => s.name && !s.user?.removed)
    .map((s) => ({ name: s.name, proficiency: s.proficiency || null, confirmed: s.user?.confirmed === true }));
  const courses = new Set();
  plans.docs.forEach((d) =>
    Object.values(d.get('certificates') || {}).forEach((c) => c?.status === 'accepted' && !c.testMode && c.courseTitle && courses.add(c.courseTitle)),
  );
  const education = (p.education || []).map((e) => [e.qualification, e.institution].filter(Boolean).join(', ')).filter(Boolean);
  const certifications = (p.certifications || []).map((c) => (typeof c === 'string' ? c : c?.name)).filter(Boolean);
  const shortlist = u.shortlist || [];
  const cvText = redact(text.get('text') || '', u.lastName).replace(/\s+/g, ' ').trim();
  const lastActive = Date.parse(authUser?.metadata?.lastRefreshTime || authUser?.metadata?.lastSignInTime || '') || null;
  const joined = u.createdAt?.toMillis?.() || null;
  const learning = await learningOf({ u, baseline, plans: plans.docs, opps, joined });
  const data = {
    id: uid,
    name: `${u.firstName || p.fullName?.split(' ')[0] || 'Candidate'} ${initial(u.lastName)}${u.lastName ? '.' : ''}`.trim(),
    headline: p.headline || '',
    location: p.location || '',
    yearsExperience: Number.isFinite(p.yearsExperience) ? p.yearsExperience : null,
    roles: (p.work || []).map((w) => w.title).filter(Boolean).slice(0, 5),
    education,
    educationLevel: eduLevel([...education, ...certifications]),
    certifications: certifications.slice(0, 8),
    finishedCourses: [...courses],
    goingFor: [...new Set(shortlist.map((j) => j.title).filter(Boolean))].slice(0, 5),
    skills,
    lastActive,
    joined,
    learning,
    // search index (normalised) - never sent to the browser
    _idx: {
      headline: norm(p.headline),
      roles: norm((p.work || []).map((w) => w.title).join(' | ')),
      skills: norm(skills.map((s) => s.name).join(' | ')),
      quals: norm([...education, ...certifications, ...courses].join(' | ')),
      going: norm(shortlist.map((j) => j.title).join(' | ')),
      place: norm([p.location, ...shortlist.map((j) => [j.location?.city, j.location?.province].join(' '))].join(' | ')),
      cv: norm(cvText),
    },
    languages: (p.languages || []).map((l) => (typeof l === 'string' ? l : l?.name || l?.language || '')).filter(Boolean).slice(0, 10),
    province: provinceOf([p.location, ...shortlist.map((j) => [j.location?.city, j.location?.province].join(' '))].join(' | ')),
    licence: LICENCE.test(text.get('text') || ''),
    _cvText: cvText,
  };
  cache.set(uid, { at: Date.now(), data });
  return data;
}

// ----------------------------------------------------------- learning ------
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const daysTo = (ymd) => Math.ceil((Date.parse(`${ymd}T23:59:59+02:00`) - Date.now()) / 864e5);
const COURSE_DONE = /^You completed the course/;

/**
 * Learning story for recruiters (owner 2026-12-13): courses in progress and
 * done (self-reported or with an accepted certificate), how ready they are for
 * each job they're working towards, how often they finish courses, and which
 * direction they're heading. Built from what the app already stores:
 *   users.chasing        courses in progress (progress = time used, as in the app)
 *   jobPlans need/certificates   courses per job + certificate checks
 *   baseline skills      "Completed course" taps (User reported evidence)
 *   vacancies.occupation / opportunities.directions   direction
 * Certificates from the App Review test account (testMode) are listed but not counted.
 */
async function learningOf({ u, baseline, plans, opps, joined }) {
  const skills = (baseline?.skills || []).filter((s) => !s.user?.removed);
  const known = new Set(skills.map((s) => slugify(s.user?.corrected?.name || s.name)));

  // finished: self-reported "Completed course" + accepted certificates
  const completed = [];
  for (const s of skills) {
    const ev = (s.evidence || []).find((e) => e.type === 'User reported' && COURSE_DONE.test(e.quote || ''));
    if (ev) completed.push({ name: s.name, at: s.extractedAt || null, proof: 'self-reported' });
  }
  const certs = [];
  for (const p of plans) {
    for (const [key, c] of Object.entries(p.get('certificates') || {})) {
      if (c?.status !== 'accepted') continue;
      const name = c.courseTitle || (p.get('need') || []).find((n) => n.key === key)?.name || key;
      certs.push({ name, at: c.at || null, proof: 'certificate', issuer: c.issuer || '', year: c.year || '', test: !!c.testMode, forJob: p.get('job')?.title || '' });
    }
  }
  const certNames = new Set(certs.filter((c) => !c.test).map((c) => slugify(c.name)));
  const done = [...certs, ...completed.filter((c) => !certNames.has(slugify(c.name)))].sort((a, b) => (b.at || 0) - (a.at || 0));
  const counted = done.filter((c) => !c.test);

  // in progress: chased courses (the app's bar is time used from start to due date)
  const inProgress = (u.chasing || [])
    .filter((c) => c.dueDate && daysTo(c.dueDate) >= 0)
    .map((c) => {
      const end = Date.parse(`${c.dueDate}T23:59:59+02:00`);
      const span = Math.max(1, end - (c.startedAt || end));
      return {
        name: c.name,
        forJob: c.forJob || '',
        startedAt: c.startedAt || null,
        dueDate: c.dueDate,
        daysLeft: daysTo(c.dueDate),
        timeUsedPct: Math.min(100, Math.max(0, Math.round(((Date.now() - (c.startedAt || Date.now())) / span) * 100))),
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  // readiness per job they're working towards (job plans + saved jobs)
  const shortlist = u.shortlist || [];
  const vacIds = [...new Set([...shortlist.map((j) => j.vacancyId), ...plans.map((p) => p.get('vacancyId'))].filter(Boolean))];
  const vacs = vacIds.length ? await db().getAll(...vacIds.map((id) => db().doc(`vacancies/${id}`))) : [];
  const occ = new Map(vacs.filter((v) => v.exists).map((v) => [v.id, v.get('occupation') || '']));
  const planBy = new Map(plans.map((p) => [p.get('vacancyId'), p]));
  const jobs = vacIds
    .map((id) => {
      const s = shortlist.find((j) => j.vacancyId === id);
      const p = planBy.get(id);
      const job = p?.get('job') || {};
      const need = (p?.get('need') || []).filter((n) => !n.edge);
      const courses = need.map((n) => {
        const c = p.get('certificates')?.[n.key];
        const status = c?.status === 'accepted' ? (c.testMode ? 'certificate (test)' : 'certificate') : n.status === 'have' || known.has(n.key) ? 'done' : c?.status === 'rejected' ? 'certificate rejected' : 'to do';
        return { name: n.name, status };
      });
      const doneN = courses.filter((c) => c.status === 'done' || c.status === 'certificate').length; // test certificates don't count
      return {
        title: s?.title || job.title || '',
        employer: s?.employer || job.employer || '',
        occupation: occ.get(id) || '',
        closingDate: s?.closingDate || job.closingDate || null,
        courses,
        coursesDone: doneN,
        coursesTotal: courses.length,
        readinessPct: courses.length ? Math.round((doneN / courses.length) * 100) : null,
        cvReady: !!p?.get('tailoredCv')?.at,
        applied: p?.get('feedback')?.outcome || null,
      };
    })
    .filter((j) => j.title)
    .sort((a, b) => (b.readinessPct ?? -1) - (a.readinessPct ?? -1));

  // pace: how often they finish courses
  const now = Date.now();
  const since = Math.min(joined || now, ...counted.map((c) => c.at || now));
  const months = Math.max(1, (now - since) / (30 * 864e5));
  const pace = {
    completed: counted.length,
    withCertificate: counted.filter((c) => c.proof === 'certificate').length,
    last30: counted.filter((c) => c.at && now - c.at <= 30 * 864e5).length,
    last90: counted.filter((c) => c.at && now - c.at <= 90 * 864e5).length,
    perMonth: Math.round((counted.length / months) * 10) / 10,
    lastCompletedAt: counted[0]?.at || null,
    inProgress: inProgress.length,
  };

  // direction: the kinds of jobs they save and prepare for, and what they're learning
  const tally = new Map();
  jobs.forEach((j) => j.occupation && tally.set(j.occupation, (tally.get(j.occupation) || 0) + (j.coursesTotal ? 2 : 1)));
  const heading = [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 3);
  const direction = {
    heading,
    targetRoles: [...new Set(jobs.map((j) => j.title))].slice(0, 5),
    learningFocus: [...new Set([...inProgress.map((c) => c.name), ...done.map((c) => c.name)])].slice(0, 6),
    suggestedPaths: (opps?.get('directions') || []).map((d) => d?.name).filter(Boolean).slice(0, 4),
  };
  return { pace, inProgress, completed: done, jobs, direction };
}

// ------------------------------------------------------------ the person ------
// Design (owner 2026-12-13, recruiter dashboard): start from how it makes the
// recruiter feel - "I get this person in five seconds", "I can see who's
// hungry", "I know what to say when I call" - then the tech. Plain rules over
// stored data; no AI call, nothing invented.
const lc = (s) => String(s || '').toLowerCase();
const cap = (s) => String(s || '').replace(/^./, (ch) => ch.toUpperCase());
const fmtDay = (ymd) => (ymd ? new Date(`${ymd}T12:00:00+02:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : '');
const courseWord = (n) => `${n} course${n === 1 ? '' : 's'}`;
/** Heading somewhere their job titles/headline don't already say -> a career switcher. */
function switching(c) {
  const to = c.learning.direction.heading[0];
  if (!to) return null;
  const now = lc([c.headline, ...c.roles].join(' '));
  const words = lc(to).split(/\W+/).filter((w) => w.length > 3);
  return words.some((w) => now.includes(w)) ? null : to;
}

/** One line: who they are, where they're heading, how fast. */
function storyOf(c) {
  const L = c.learning;
  const who = c.headline || c.roles[0] || 'Candidate';
  const yrs = c.yearsExperience ? `, ${c.yearsExperience} yr${c.yearsExperience === 1 ? '' : 's'}` : '';
  const to = L.direction.heading[0];
  const sw = switching(c);
  const move = sw ? ` → moving into ${sw}` : to ? ` → growing in ${to}` : '';
  const pace = [];
  if (L.pace.inProgress) pace.push(`${courseWord(L.pace.inProgress)} under way`);
  if (L.pace.completed) pace.push(`${L.pace.completed} finished`);
  const applied = L.jobs.filter((j) => j.applied).length;
  if (applied) pace.push(`applied to ${applied} role${applied === 1 ? '' : 's'}`);
  return `${who}${yrs}${move}${pace.length ? `. ${cap(pace.join(', '))}.` : '.'}`;
}

/** Momentum at a glance. */
function badgesOf(c) {
  const L = c.learning;
  const b = [];
  if (L.pace.inProgress) b.push({ key: 'learning', label: 'Learning now' });
  if (switching(c)) b.push({ key: 'switch', label: 'Career switcher' });
  if (L.jobs.some((j) => j.applied)) b.push({ key: 'applying', label: 'Applying' });
  if (L.pace.withCertificate) b.push({ key: 'cert', label: 'Certified' });
  if (L.jobs.some((j) => j.coursesTotal && j.readinessPct === 100)) b.push({ key: 'ready', label: 'Job-ready' });
  return b;
}

/** The little extra: what to talk about, and a first message in their words. */
function outreach(c, firstName, recruiter) {
  const L = c.learning;
  const points = [];
  const sw = switching(c);
  if (sw && c.roles[0]) points.push(`Career switch: from ${c.roles[0]} towards ${sw}. Ask what's drawing them there, and what they'll bring from their time as ${c.roles[0]}.`);
  const course = L.inProgress[0];
  if (course) points.push(`They're doing "${course.name}" right now (due ${fmtDay(course.dueDate)}). Ask how it's going and what they've built with it.`);
  if (L.inProgress.length > 1) points.push(`${courseWord(L.inProgress.length)} on the go at once - a sign of drive; ask how they're balancing them.`);
  const applied = L.jobs.find((j) => j.applied);
  if (applied) points.push(`They applied for ${applied.title}${applied.employer && !applied.title.includes(applied.employer) ? ` at ${applied.employer}` : ''}. Ask how it went - it tells you what they're really after.`);
  const job = L.jobs.find((j) => j.coursesTotal && !j.applied);
  if (job) points.push(`Preparing for ${job.title}: ${job.coursesDone}/${job.coursesTotal} courses done. Your role could be the one they're getting ready for.`);
  const done = L.completed.find((x) => !x.test);
  if (done) points.push(`Finished "${done.name}"${done.proof === 'certificate' ? ' with a certificate' : ''} - proof they follow through.`);
  const strong = c.certifications[0] || c.skills.find((s) => s.confirmed)?.name;
  if (strong) points.push(`Strongest existing proof: ${strong}.`);
  if (!points.length) points.push(`Ask what kind of tech role they're hoping for - they haven't started courses on Skills to Tech yet.`);

  const to = L.direction.heading[0];
  const hook = course
    ? `noticed you're working on ${course.name}${to ? ` on your way into ${to.toLowerCase()}` : ''}`
    : to ? `noticed you're building towards ${to.toLowerCase()}` : `liked your background${c.roles[0] ? ` as ${/^[aeiou]/i.test(c.roles[0]) ? 'an' : 'a'} ${c.roles[0].toLowerCase()}` : ''}`;
  const subject = `${to ? `${to} opportunity` : 'An opportunity'} - ${recruiter.company || 'let\'s chat'}`;
  const body = [
    `Hi ${firstName || 'there'},`,
    '',
    `I'm ${recruiter.name || 'a recruiter'}${recruiter.company ? ` from ${recruiter.company}` : ''}. I came across your profile on Skills to Tech and ${hook} - that kind of initiative stands out.`,
    '',
    `I'm working on a role that could suit where you're heading, and I'd love to hear more about your plans. Would you be open to a quick call this week?`,
    '',
    'Kind regards,',
    recruiter.name || '',
    recruiter.company || '',
  ].join('\n');
  return { points: points.slice(0, 5), email: { subject, body } };
}

const FIELDS = [
  ['headline', 4, 'headline'],
  ['roles', 4, 'job titles'],
  ['skills', 3, 'skills'],
  ['quals', 2, 'qualifications'],
  ['going', 2, 'jobs they want'],
  ['cv', 1, 'CV'],
];

/** Score a candidate against the search; null = filtered out. */
function score(c, f) {
  const x = c._idx;
  if (f.minYears != null && (c.yearsExperience ?? -1) < f.minYears) return null;
  if (f.location && !has(x.place, f.location)) return null;
  if (f.education && c.educationLevel < f.education) return null;
  if (f.activeDays && (!c.lastActive || Date.now() - c.lastActive > f.activeDays * 864e5)) return null;
  // -word: not about who they are/want to be. Not the full CV ("senior management" is everywhere).
  for (const t of f.exclude) if (['headline', 'roles', 'skills', 'going'].some((k) => has(x[k], t))) return null;

  const matchedSkills = [];
  const matchedIn = new Set();
  const terms = [];
  let points = 0;
  for (const want of f.skills) {
    const hit = c.skills.find((s) => has(norm(s.name), want));
    if (hit) {
      matchedSkills.push(hit.name);
      points += 6 + (hit.confirmed ? 1 : 0);
      matchedIn.add('skills');
    } else if (has(x.cv, want) || has(x.roles, want) || has(x.quals, want)) {
      points += 2; // in the CV, but not among their extracted skills
      matchedIn.add('CV');
    } else return null; // every listed skill is required
    terms.push(want);
  }
  for (const alts of f.clauses) {
    let best = 0;
    for (const t of alts) {
      let p = 0;
      for (const [k, w, label] of FIELDS) {
        if (!has(x[k], t)) continue;
        p += w;
        matchedIn.add(label);
        if (k === 'cv') p += Math.min(4, x.cv.split(` ${t}`).length - 2) * 0.3; // more mentions, a little higher
      }
      if (p) {
        terms.push(t);
        const s = c.skills.find((sk) => has(norm(sk.name), t));
        if (s && !matchedSkills.includes(s.name)) matchedSkills.push(s.name);
      }
      best = Math.max(best, p);
    }
    if (!best) return null; // every word / phrase (or one of its OR alternatives) is required
    points += best;
  }
  points += c.skills.filter((s) => s.confirmed).length * 0.05 + (c.finishedCourses.length ? 1 : 0);
  return { points, matchedSkills, matchedIn: [...matchedIn], terms };
}

/** A short piece of the (redacted) CV around the first matched word. */
function snippet(c, terms) {
  const text = c._cvText;
  if (!terms.length || !text) return '';
  const lower = text.toLowerCase();
  // prefer a match in the body: the top of a CV is name + contact details
  const body = Math.min(300, Math.floor(text.length / 4));
  let at = -1;
  for (const from of [body, 0]) {
    for (const t of terms) {
      const re = new RegExp(`\\b${escRe(t.trim()).replace(/\s+/g, '[^a-z0-9]+')}`, 'gi');
      re.lastIndex = from;
      const m = re.exec(lower);
      if (m && (at < 0 || m.index < at)) at = m.index;
    }
    if (at >= 0) break;
  }
  if (at < 0) return '';
  const start = Math.max(0, text.lastIndexOf(' ', Math.max(0, at - 90)) + 1);
  const end = Math.min(text.length, at + 160);
  const cut = text.indexOf(' ', end);
  return `${start > 0 ? '… ' : ''}${text.slice(start, cut > 0 ? cut : end).trim()}${end < text.length ? ' …' : ''}`;
}

/** What the browser gets for one search result (no index, no raw CV text). full: learning panel shown open. */
function preview(c, s, notes, full = false) {
  const top = [...new Set([...(s?.matchedSkills || []), ...c.skills.filter((x) => x.confirmed).map((x) => x.name), ...c.skills.map((x) => x.name)])];
  return {
    id: c.id,
    name: c.name,
    headline: c.headline,
    location: c.location,
    yearsExperience: c.yearsExperience,
    roles: c.roles,
    education: c.education.slice(0, 3),
    educationLevel: EDU_NAME[c.educationLevel] || null,
    certifications: c.certifications,
    finishedCourses: c.finishedCourses,
    goingFor: c.goingFor,
    skills: top.slice(0, 14),
    skillCount: c.skills.length,
    matchedSkills: s?.matchedSkills || [],
    matchedIn: s?.matchedIn || [],
    terms: s?.terms || [],
    snippet: s ? snippet(c, s.terms) : '',
    lastActive: c.lastActive,
    shortlisted: notes.has(c.id),
    note: notes.notesAll?.get(c.id) || notes.get(c.id) || '',
    shortlistedFor: notes.roles?.get(c.id) || [],
    learning: c.learning,
    expanded: full, // shortlist/learners: show the learning panel open
    story: storyOf(c),
    badges: badgesOf(c),
  };
}

// ---------------------------------------------------------- shortlist ------
// SHORTLIST = role-based records (owner 2026-12-13: "I shortlisted this person with these skills
// for this role - with 100 people for 100 roles I know who is here for which role and which
// questions to ask, whether it was a normal search, an AI drop or a deep search").
//   recruiterShortlist/{rUid}_{cUid}_{roleKey}: { candidateUid, roleKey, role: { title, source:
//     search|match|deep, matchId?, query? }, why, matched[], gaps[], score?, verdict?,
//     questions[], stage, note, at }   (old docs without roleKey show as "No role")
//   recruiterNotes/{rUid}_{cUid}: { note }  - the private note on the CV
const devEntries = new Map(); // dev mode: id -> entry
const devNotes = new Map(); // dev mode: cUid -> note
const roleKeyOf = (title) => String(title || 'no-role').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'no-role';
const STAGES = ['shortlisted', 'phone', 'interview', 'offer', 'hired', 'not_progressing'];
async function entriesOf(req) {
  if (req.dev) return [...devEntries.values()];
  return (await db().collection('recruiterShortlist').where('recruiterUid', '==', req.uid).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
}
/** cUid -> note for everyone on the shortlist; .roles: cUid -> [role titles]; .notesAll: private notes */
async function shortlistNotes(req) {
  const [entries, notes] = await Promise.all([
    entriesOf(req),
    req.dev ? Promise.resolve([...devNotes.entries()]) : db().collection('recruiterNotes').where('recruiterUid', '==', req.uid).get().then((q) => q.docs.map((d) => [d.get('candidateUid'), d.get('note') || ''])),
  ]);
  const m = new Map();
  m.roles = new Map();
  m.notesAll = new Map(notes);
  for (const e of entries.sort((a, b) => a.at - b.at)) {
    m.set(e.candidateUid, m.notesAll.get(e.candidateUid) || e.note || '');
    m.roles.set(e.candidateUid, [...(m.roles.get(e.candidateUid) || []), e.role?.title || 'No role']);
  }
  return m;
}

/** Search parameters -> filters (shared by the search and by shortlisting from a search). */
function filtersFrom(qy) {
  const { clauses, exclude } = parseQuery(qy.q);
  const num = (v, name) => {
    if (v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${name} must be a number.`);
    return n;
  };
  const f = {
    clauses,
    exclude,
    skills: String(qy.skills || '').split(',').map((s) => norm(s).trim()).filter(Boolean).slice(0, 10),
    location: norm(String(qy.location || '').slice(0, 60)).trim(),
    minYears: num(qy.minYears, 'Years of experience'),
    education: EDU_LEVEL[qy.education] || 0,
    activeDays: num(qy.active, 'Active within'),
    // more filters
    province: PROVINCES.find((pv) => pv === qy.province) || null,
    maxYears: num(qy.maxYears, 'Maximum years'),
    title: norm(String(qy.title || '').slice(0, 60)).trim(),
    cert: norm(String(qy.cert || '').slice(0, 60)).trim(),
    field: norm(String(qy.field || '').slice(0, 60)).trim(),
    heading: String(qy.heading || '').slice(0, 60),
    momentum: String(qy.momentum || '').split(',').filter((k) => ['learning', 'switch', 'applying', 'cert', 'ready'].includes(k)),
    language: LANGUAGES.find((l) => l === qy.language) || null,
    licence: qy.licence === '1',
    hideShortlisted: qy.hideShortlisted === '1',
    hideViewed: qy.hideViewed === '1',
  };
  const advanced = f.province || f.maxYears != null || f.title || f.cert || f.field || f.heading || f.momentum.length || f.language || f.licence;
  return { f, advanced, num };
}

/** The "More filters" panel (all must pass). */
function passesMore(c, f, notes, viewed) {
  const has = (list, want) => list.some((t) => norm(t).includes(` ${want}`));
  if (f.province && c.province !== f.province) return false;
  if (f.maxYears != null && (c.yearsExperience ?? 0) > f.maxYears) return false;
  if (f.title && !has([c.headline, ...c.roles], f.title)) return false;
  if (f.cert && !has([...c.certifications, ...c.finishedCourses, ...c.learning.completed.filter((x) => !x.test).map((x) => x.name)], f.cert)) return false;
  if (f.field && !has(c.education, f.field)) return false;
  if (f.heading && !c.learning.direction.heading.includes(f.heading)) return false;
  if (f.momentum.length) {
    const b = new Set(badgesOf(c).map((x) => x.key));
    if (!f.momentum.every((k) => b.has(k))) return false;
  }
  if (f.language && !speaks(c.languages || [], f.language)) return false;
  if (f.licence && !c.licence) return false;
  if (f.hideShortlisted && notes.has(c.id)) return false;
  if (f.hideViewed && viewed.has(c.id)) return false;
  return true;
}

/** Choices for the "More filters" panel. */
router.get(
  '/search-options',
  recruiterOnly(async (req, res) => {
    const { OCCUPATIONS } = require('./vacancy/analyze');
    res.json({ provinces: PROVINCES, languages: LANGUAGES, headings: OCCUPATIONS });
  }),
);

// ------------------------------------------------------------- routes ------
async function revealsToday(uid) {
  const snap = await db().collection('recruiterViews').where('recruiterUid', '==', uid).where('day', '==', today()).count().get();
  return snap.data().count;
}

router.get(
  '/me',
  recruiterOnly(async (req, res) => {
    const [used, notes, tokens] = await Promise.all([req.dev ? 0 : revealsToday(req.uid), shortlistNotes(req), require('./recruiter-wallet').balanceOf(req)]);
    res.json({ name: req.recruiter.name || '', company: req.recruiter.company || '', role: req.isManager ? 'manager' : 'member', team: req.team, revealsLeftToday: REVEALS_PER_DAY - used, shortlisted: notes.size, tokens });
  }),
);

router.get(
  '/candidates',
  recruiterOnly(async (req, res) => {
    const qy = req.query;
    const { f, advanced, num } = filtersFrom(qy);
    // POPIA minimality (owner 2026-12-13): no browsing the whole pool - people only appear
    // for a search the recruiter actually ran (a keyword or at least one filter; sort alone isn't one)
    if (!f.clauses.length && !f.exclude.length && !f.skills.length && !f.location && f.minYears == null && !f.education && !f.activeDays && !advanced) {
      throw new HttpError(400, 'Type a search or choose a filter to see candidates.');
    }
    const sort = ['relevance', 'active', 'experience', 'newest', 'learning'].includes(qy.sort) ? qy.sort : 'relevance';
    const page = Math.max(1, Math.floor(num(qy.page, 'Page') || 1));

    const [docs, notes] = await Promise.all([optedIn(), shortlistNotes(req)]);
    const people = (await Promise.all(docs.map(enrich))).filter(Boolean);
    const by = {
      relevance: (a, b) => b.s.points - a.s.points || (b.c.lastActive || 0) - (a.c.lastActive || 0),
      active: (a, b) => (b.c.lastActive || 0) - (a.c.lastActive || 0),
      experience: (a, b) => (b.c.yearsExperience ?? -1) - (a.c.yearsExperience ?? -1) || b.s.points - a.s.points,
      newest: (a, b) => (b.c.joined || 0) - (a.c.joined || 0),
      // most active learners: recent completions, then total, then courses under way
      learning: (a, b) => {
        const k = (x) => x.c.learning.pace;
        return k(b).last90 - k(a).last90 || k(b).completed - k(a).completed || k(b).inProgress - k(a).inProgress || b.s.points - a.s.points;
      },
    }[sort];
    // "hide people I've already opened": this recruiter's CV-open log
    const viewed = f.hideViewed && !req.dev ? new Set((await db().collection('recruiterViews').where('recruiterUid', '==', req.uid).get()).docs.map((d) => d.get('candidateUid'))) : new Set();
    const hits = people
      .filter((c) => passesMore(c, f, notes, viewed))
      .map((c) => ({ c, s: score(c, f) }))
      .filter((h) => h.s)
      .sort(by);
    const pages = Math.max(1, Math.ceil(hits.length / PAGE_SIZE));
    res.json({
      total: hits.length,
      pool: people.length,
      page,
      pages,
      candidates: hits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(({ c, s }) => preview(c, s, notes)),
    });
  }),
);

/** Throws unless the candidate still shares their CV; returns { userDoc, profile }. */
/** Throws unless the candidate shares their CV - with everyone (Settings) or with this team ("I'm interested" in its job). */
async function sharing(uid, req) {
  const userDoc = await db().doc(`users/${uid}`).get();
  const ok = userDoc.exists && (userDoc.get('shareWithEmployers') === true || (req && (await require('./recruiter-jobs').interestedInTeam(req.team, uid))));
  if (!ok) throw new HttpError(404, 'This candidate is no longer sharing their CV.');
  const cv = await store.getProfile(uid);
  if (!cv?.profile) throw new HttpError(404, 'This candidate has no CV yet.');
  return { userDoc, profile: cv.profile };
}

router.post(
  '/candidates/:id/reveal',
  recruiterOnly(async (req, res) => {
    const uid = String(req.params.id);
    const { userDoc, profile: p } = await sharing(uid, req);

    // already revealed today -> show again without using up the allowance
    if (!req.dev) {
      const prior = await db().collection('recruiterViews').where('recruiterUid', '==', req.uid).where('candidateUid', '==', uid).where('day', '==', today()).limit(1).get();
      if (prior.empty) {
        if ((await revealsToday(req.uid)) >= REVEALS_PER_DAY) throw new HttpError(429, "You've opened a lot of CVs today. To protect our members' privacy there's a daily safety limit - please carry on tomorrow, or contact us if you need more.");
        await db().collection('recruiterViews').add({
          recruiterUid: req.uid,
          recruiterName: req.recruiter.name || '',
          company: req.recruiter.company || '',
          candidateUid: uid,
          day: today(),
          at: Date.now(),
          shareConsentAt: userDoc.get('shareConsentAt') || null,
        });
      }
    }

    const u = userDoc.data();
    const c = await enrich(userDoc);
    const notes = await shortlistNotes(req);
    res.json({
      candidate: {
        id: uid,
        fullName: p.fullName || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        email: u.email || p.email || '',
        phone: p.phone || '',
        headline: p.headline || '',
        location: p.location || '',
        links: p.links || [],
        bio: p.bio || '',
        yearsExperience: p.yearsExperience ?? null,
        work: (p.work || []).map((w) => ({ title: w.title, company: w.company, location: w.location, start: w.start, end: w.end, current: !!w.current, highlights: w.highlights || [] })),
        education: p.education || [],
        certifications: p.certifications || [],
        languages: p.languages || [],
        achievements: p.achievements || [],
        skills: c?.skills.map((s) => s.name) || [],
        finishedCourses: c?.finishedCourses || [],
        goingFor: c?.goingFor || [],
        learning: c?.learning || null,
        story: c ? storyOf(c) : '',
        badges: c ? badgesOf(c) : [],
        outreach: c ? outreach(c, u.firstName || p.fullName?.split(' ')[0], req.recruiter) : null,
        lastActive: c?.lastActive || null,
        shortlisted: notes.has(uid),
        note: notes.get(uid) || '',
      },
    });
  }),
);

router.get(
  '/candidates/:id/cv.docx',
  recruiterOnly(async (req, res) => {
    const uid = String(req.params.id);
    const { userDoc, profile } = await sharing(uid, req);
    if (!req.dev) {
      const seen = await db().collection('recruiterViews').where('recruiterUid', '==', req.uid).where('candidateUid', '==', uid).limit(1).get();
      if (seen.empty) throw new HttpError(403, 'Open the CV first.');
    }
    const c = await enrich(userDoc);
    const { build } = require('./export-routes');
    const buf = await Packer.toBuffer(build({ profile: { ...profile, email: userDoc.get('email') || profile.email }, skills: (c?.skills || []).map((s) => s.name).slice(0, 30) }));
    const fileName = `${String(profile.fullName || 'Candidate').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '_')}_CV.docx`;
    res.json({ fileName, data: buf.toString('base64') });
  }),
);

/** The shortlist, grouped by role. */
router.get(
  '/shortlist',
  recruiterOnly(async (req, res) => {
    const entries = await entriesOf(req);
    const notes = await shortlistNotes(req);
    const ids = [...new Set(entries.map((e) => e.candidateUid))];
    const docs = await Promise.all(ids.map((uid) => db().doc(`users/${uid}`).get()));
    const { interestedInTeam } = require('./recruiter-jobs');
    const visible = await Promise.all(docs.map(async (d) => d.exists && (d.get('shareWithEmployers') === true || (await interestedInTeam(req.team, d.id)))));
    const people = new Map((await Promise.all(docs.filter((d, k) => visible[k]).map((d) => enrich(d)))).filter(Boolean).map((c) => [c.id, c]));
    const roles = new Map();
    for (const e of entries) {
      const c = people.get(e.candidateUid);
      if (!c) continue; // stopped sharing: drops off at once
      const key = e.roleKey || 'no-role';
      if (!roles.has(key)) roles.set(key, { key, title: e.role?.title || 'No role', entries: [], latest: 0 });
      const r = roles.get(key);
      r.entries.push({ id: e.id, source: e.role?.source || 'legacy', query: e.role?.query || '', matchId: e.role?.matchId || null, why: e.why || '', matched: e.matched || [], gaps: e.gaps || [], score: e.score ?? null, verdict: e.verdict || null, questions: e.questions || [], stage: e.stage || 'shortlisted', note: e.note || '', at: e.at, person: preview(c, null, notes, true) });
      r.latest = Math.max(r.latest, e.at || 0);
    }
    const list = [...roles.values()].sort((x, y) => y.latest - x.latest);
    list.forEach((r) => r.entries.sort((x, y) => (y.score ?? -1) - (x.score ?? -1) || y.at - x.at));
    res.json({ total: list.reduce((n, r) => n + r.entries.length, 0), roles: list });
  }),
);

/** Role names to offer when shortlisting from a search: roles in use + recent job searches. */
router.get(
  '/shortlist/roles',
  recruiterOnly(async (req, res) => {
    const entries = await entriesOf(req);
    const matches = req.dev ? [] : (await db().collection('recruiterMatches').where('recruiterUid', '==', req.uid).get()).docs.map((d) => d.data()).filter((m) => m.requirements && m.kind !== 'deep');
    const titles = [...entries.sort((a, b) => b.at - a.at).map((e) => e.role?.title), ...matches.sort((a, b) => b.createdAt - a.createdAt).map((m) => m.name || m.requirements.title)].filter((t) => t && t !== 'No role');
    res.json({ roles: [...new Set(titles)].slice(0, 20) });
  }),
);

/**
 * Add someone to the shortlist for a role.
 *   { candidateId, roleTitle, source: 'search', params }   - from Search CVs (reason = what the search matched)
 *   { candidateId, matchId }                                - from an AI job search (role = the job; AI reason, skills, gaps, score, questions)
 */
async function addEntry(req, body) {
  const cid = String(body.candidateId || '');
  const { userDoc } = await sharing(cid, req);
  const c = await enrich(userDoc);
  let entry;
  if (body.matchId) {
    const m = await require('./recruiter-match').loadMatchFor(req, String(body.matchId));
    const deep = m.results?.[cid];
    const q = deep || m.quick?.[cid];
    if (!q) throw new HttpError(404, 'That candidate is not in this job search.');
    const reqs = q.requirements || [];
    entry = {
      role: { title: m.name || m.requirements.title, source: deep ? 'deep' : 'match', matchId: m.id },
      why: q.headline || '',
      matched: reqs.filter((r) => r.status === 'met' || r.status === 'partial').map((r) => r.requirement).slice(0, 10),
      gaps: reqs.filter((r) => r.importance !== 'nice' && (r.status === 'missing' || r.status === 'learning')).map((r) => (r.status === 'learning' ? `${r.requirement} (learning now)` : r.requirement)).slice(0, 6),
      score: q.score ?? null,
      verdict: q.verdict || null,
      questions: deep?.interviewQuestions || [],
    };
  } else {
    const title = String(body.roleTitle || '').trim().slice(0, 80);
    if (!title) throw new HttpError(400, 'Name the role you are shortlisting for.');
    const params = Object.fromEntries(PARAM_KEYS.map((k) => [k, String(body.params?.[k] ?? '').slice(0, 200)]));
    const { f } = filtersFrom(params);
    const sc = score(c, f);
    const snip = sc ? snippet(c, sc.terms) : '';
    const query = [params.q && `"${params.q}"`, params.skills && `skills: ${params.skills}`, params.title && `title: ${params.title}`, params.cert && `cert: ${params.cert}`, params.province, params.location].filter(Boolean).join(' · ');
    const fromJob = body.source === 'job';
    entry = {
      role: { title, source: fromJob ? 'job' : 'search', query: fromJob ? '' : query },
      why: fromJob ? `Said "I'm interested" in your job. ${c.headline || ''}`.trim() : snip ? `CV says: ${snip}` : c.headline || '',
      matched: [...new Set([...(sc?.matchedSkills || []), ...c.skills.filter((x) => x.confirmed).map((x) => x.name)])].slice(0, 10),
      gaps: [],
      score: null,
      verdict: null,
      questions: [],
    };
  }
  const roleKey = roleKeyOf(entry.role.title);
  const id = `${req.uid}_${cid}_${roleKey}`;
  const doc = { ...entry, recruiterUid: req.uid, teamId: req.team || null, candidateUid: cid, roleKey, stage: 'shortlisted', note: '', at: Date.now() };
  if (req.dev) devEntries.set(id, { id, ...(devEntries.get(id) || {}), ...doc });
  else await db().doc(`recruiterShortlist/${id}`).set(doc, { merge: true });
  return { id, role: entry.role.title };
}
router.post(
  '/shortlist/entry',
  recruiterOnly(async (req, res) => res.json(await addEntry(req, req.body || {}))),
);

async function loadEntry(req, id) {
  const e = req.dev ? devEntries.get(id) : (await db().doc(`recruiterShortlist/${id}`).get()).data();
  if (!e || e.recruiterUid !== req.uid) throw new HttpError(404, 'That shortlist entry was not found.');
  return { id, ...e };
}
async function saveEntry(req, id, patch) {
  if (req.dev) devEntries.set(id, { ...devEntries.get(id), ...patch });
  else await db().doc(`recruiterShortlist/${id}`).set(patch, { merge: true });
}
router.put(
  '/shortlist/entry/:id',
  recruiterOnly(async (req, res) => {
    const id = String(req.params.id);
    await loadEntry(req, id);
    const patch = { updatedAt: Date.now() };
    if (STAGES.includes(req.body?.stage)) patch.stage = req.body.stage;
    if (typeof req.body?.note === 'string') patch.note = req.body.note.slice(0, 2000);
    await saveEntry(req, id, patch);
    res.json({ ok: true });
  }),
);
router.delete(
  '/shortlist/entry/:id',
  recruiterOnly(async (req, res) => {
    const id = String(req.params.id);
    await loadEntry(req, id);
    if (req.dev) devEntries.delete(id);
    else await db().doc(`recruiterShortlist/${id}`).delete();
    res.json({ ok: true });
  }),
);

/**
 * Un-shortlist (owner 2026-12-13: "clicking shortlist again removes you from the shortlist").
 *   DELETE /shortlist/candidate/:cid?role=<title>   one role
 *   DELETE /shortlist/candidate/:cid                every role they're on
 */
router.delete(
  '/shortlist/candidate/:cid',
  recruiterOnly(async (req, res) => {
    const cid = String(req.params.cid);
    const role = req.query.role ? roleKeyOf(String(req.query.role)) : null;
    const mine = (await entriesOf(req)).filter((e) => e.candidateUid === cid && (!role || (e.roleKey || 'no-role') === role));
    if (req.dev) mine.forEach((e) => devEntries.delete(e.id));
    else await Promise.all(mine.map((e) => db().doc(`recruiterShortlist/${e.id}`).delete()));
    res.json({ ok: true, removed: mine.length });
  }),
);

/**
 * Three phone-interview questions for this person for this role, with what a good answer
 * sounds like - for entries without a deep check. Claude Haiku (~R0.01), free to the recruiter,
 * capped per day. Uses the job checklist when the entry came from a job search.
 */
const QUESTIONS_PER_DAY = 60;
router.post(
  '/shortlist/entry/:id/questions',
  recruiterOnly(async (req, res) => {
    const id = String(req.params.id);
    const e = await loadEntry(req, id);
    if (e.questions?.length) return res.json({ questions: e.questions });
    if (!req.dev) {
      const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
      const used = (await db().collection('recruiterShortlist').where('recruiterUid', '==', req.uid).where('questionsDay', '==', day).count().get()).data().count;
      if (used >= QUESTIONS_PER_DAY) throw new HttpError(429, 'Daily limit for generated questions reached. Please try again tomorrow.');
    }
    const userDoc = await db().doc(`users/${e.candidateUid}`).get();
    if (!userDoc.exists || userDoc.get('shareWithEmployers') !== true) throw new HttpError(404, 'This candidate is no longer sharing their CV.');
    const c = await enrich(userDoc);
    const { fingerprintText } = require('./candidate-index');
    const { questionsFor } = require('./recruiter-match');
    const questions = await questionsFor(req, { roleTitle: e.role?.title, matchId: e.role?.matchId, query: e.role?.query, gaps: e.gaps, profile: fingerprintText(c) });
    await saveEntry(req, id, { questions, questionsDay: new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10) });
    res.json({ questions });
  }),
);

/** The private note on a CV (separate from shortlisting). */
router.put(
  '/notes/:id',
  recruiterOnly(async (req, res) => {
    const uid = String(req.params.id);
    await sharing(uid, req);
    const note = String(req.body?.note ?? '').slice(0, 2000);
    if (req.dev) devNotes.set(uid, note);
    else await db().doc(`recruiterNotes/${req.uid}_${uid}`).set({ recruiterUid: req.uid, candidateUid: uid, note, at: Date.now() });
    res.json({ ok: true });
  }),
);

/** Account deletion: drop recruiters' view log and shortlist entries for this person. */
async function forgetViews(uid) {
  const [views, lists] = await Promise.all([
    db().collection('recruiterViews').where('candidateUid', '==', uid).get(),
    db().collection('recruiterShortlist').where('candidateUid', '==', uid).get(),
  ]);
  await Promise.all([...views.docs, ...lists.docs].map((d) => d.ref.delete()));
  // AI job-match results about this person
  const matches = await db().collection('recruiterMatches').where('candidateIds', 'array-contains', uid).get();
  await Promise.all(
    matches.docs.map((d) => {
      const results = { ...(d.get('results') || {}) };
      const quick = { ...(d.get('quick') || {}) };
      delete results[uid];
      delete quick[uid];
      return d.ref.update({ candidateIds: d.get('candidateIds').filter((x) => x !== uid), results, quick });
    }),
  );
  const priv = await db().collection('recruiterNotes').where('candidateUid', '==', uid).get();
  await Promise.all(priv.docs.map((d) => d.ref.delete()));
  // their search fingerprint (shortlist funnel)
  await db().doc(`candidateIndex/${uid}`).delete().catch(() => {});
  require('./candidate-index')._mem.delete(uid);
  cache.delete(uid);
}

// ------------------------------------------------------ saved searches ------
// Owner 2026-12-13: "under the profile I should be able to save advanced searches
// so I can go back and save credits". CV searches (keywords + filters) are saved
// here and re-run free; AI job matches are kept automatically (/match) and reopen
// free, with no new AI.
const devSaved = new Map(); // dev mode: id -> search
const SAVED_MAX = 50;
const PARAM_KEYS = ['q', 'skills', 'location', 'minYears', 'education', 'active', 'sort', 'province', 'maxYears', 'title', 'cert', 'field', 'heading', 'momentum', 'language', 'licence', 'hideShortlisted', 'hideViewed'];
router.get(
  '/saved',
  recruiterOnly(async (req, res) => {
    const q = db().collection('recruiterSavedSearches');
    const list = req.dev
      ? [...devSaved.values()]
      : (await (req.isManager ? q.where('teamId', '==', req.team) : q.where('recruiterUid', '==', req.uid)).get()).docs.map((d) => d.data());
    const members = await teamMembers(req);
    res.json({
      searches: list
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((x) => ({ ...x, mine: x.recruiterUid === req.uid, ownerName: x.recruiterUid === req.uid ? 'You' : members.get(x.recruiterUid) || x.ownerName || 'A teammate' })),
    });
  }),
);
router.post(
  '/saved',
  recruiterOnly(async (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const params = Object.fromEntries(PARAM_KEYS.map((k) => [k, String(req.body?.params?.[k] ?? '').slice(0, 200)]));
    if (!Object.values(params).some((v) => v && v !== 'relevance')) throw new HttpError(400, 'Type a search or choose a filter first.');
    const count = req.dev ? devSaved.size : (await db().collection('recruiterSavedSearches').where('recruiterUid', '==', req.uid).count().get()).data().count;
    if (count >= SAVED_MAX) throw new HttpError(400, `You can keep ${SAVED_MAX} saved searches. Delete one first.`);
    const s = { id: require('crypto').randomUUID(), recruiterUid: req.uid, teamId: req.team, ownerName: req.recruiter.name || '', name: name || params.q || params.skills || 'My search', params, createdAt: Date.now() };
    if (req.dev) devSaved.set(s.id, s);
    else await db().doc(`recruiterSavedSearches/${s.id}`).set(s);
    res.json({ search: s });
  }),
);
router.delete(
  '/saved/:id',
  recruiterOnly(async (req, res) => {
    const id = String(req.params.id);
    if (req.dev) devSaved.delete(id);
    else {
      const ref = db().doc(`recruiterSavedSearches/${id}`);
      if ((await ref.get()).get('recruiterUid') !== req.uid) throw new HttpError(404, 'That saved search was not found.');
      await ref.delete();
    }
    res.json({ ok: true });
  }),
);

/** Shortlist someone from an AI job search (used by recruiter-match.js). */
const setShortlist = (req, uid, matchId) => addEntry(req, { candidateId: uid, matchId });

module.exports = router;
module.exports.forgetViews = forgetViews;
// shared with recruiter-match.js (AI job matching) - assigned before it loads
Object.assign(module.exports, { recruiterOnly, enrich, optedIn, norm, shortlistNotes, preview, setShortlist, teamMembers, teamSlug });
router.use('/jobs', require('./recruiter-jobs').recruiterRouter(module.exports)); // jobs recruiters post for the app
const matchRoutes = require('./recruiter-match');
router.use('/match', matchRoutes);
router.use('/wallet', require('./recruiter-wallet').makeRouter(module.exports, matchRoutes.settleStale)); // tokens: balance, history, buy
module.exports._test = { enrich, score, optedIn, norm, parseQuery, redact, snippet, preview, storyOf, badgesOf, outreach };
