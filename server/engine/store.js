/**
 * Storage for the CV + Baseline engine. Everything is server-side only
 * (Firestore + Storage security rules deny all app/browser access), and the
 * four kinds of data are kept logically separate (spec 13):
 *
 *   Storage   cv-originals/{uid}/{docId}{ext}        the original CV file
 *   Firestore cvDocuments/{uid}                      metadata of the current file
 *             cvText/{uid}                           extracted text (+ method)
 *             cvs/{uid}                              identity profile + photo (My CV page)
 *             baselines/{uid}                        { currentVersion, versions }
 *             baselines/{uid}/versions/{v}           version summary (stats, engine, file)
 *             baselines/{uid}/versions/{v}/skills/{skillId}   one record per skill (spec 10)
 *             cvJobs/{uid}                           processing status for the app
 *
 * wipeCv(uid) deletes ALL of it (document deletion / POPIA).
 */
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const db = () => getFirestore();
const bucket = () => getStorage().bucket(process.env.FIREBASE_BUCKET);

// ------------------------------------------------------------- jobs ------
const jobRef = (uid) => db().doc(`cvJobs/${uid}`);
const setJob = (uid, data) => jobRef(uid).set({ ...data, updatedAt: Date.now() }, { merge: true });
const getJob = async (uid) => (await jobRef(uid).get()).data() || null;

// --------------------------------------------------------- documents -----
/**
 * Keeps a private copy of the uploaded CV file in Storage.
 * Returns its Storage path, or null when it could not be stored.
 *
 * Storing the original is a nice-to-have, never a blocker: if the project's
 * Storage bucket does not exist yet (e.g. a new Firebase project before
 * Storage is turned on) or Storage is briefly unreachable, the CV is still
 * read and the profile + baseline are still built. A null path is handled
 * everywhere (setDocument / wipeCv only touch Storage when a path exists).
 */
async function saveOriginal(uid, docId, buffer, ext, contentType) {
  const path = `cv-originals/${uid}/${docId}${ext}`;
  try {
    await bucket().file(path).save(buffer, { contentType, resumable: false, metadata: { cacheControl: 'private, max-age=0' } });
    return path;
  } catch (err) {
    console.warn(`[store] original CV not stored (${err.message}); continuing without it`);
    return null;
  }
}

async function setDocument(uid, meta) {
  const ref = db().doc(`cvDocuments/${uid}`);
  const old = (await ref.get()).data();
  // The FIRST upload is kept too (owner 2026-12-13: recruiters see the initial CV next to the
  // current one, "this keeps the CV honest"). Records from before this change: their first is unknown.
  const first = old ? old.first || null : { ...meta };
  await ref.set({ ...meta, first });
  // Files in between are deleted; the first and the current stay. wipeCv removes all of them.
  if (old?.storagePath && old.storagePath !== meta.storagePath && old.storagePath !== first?.storagePath) {
    await bucket().file(old.storagePath).delete({ ignoreNotFound: true }).catch(() => {});
  }
}
const getDocument = async (uid) => (await db().doc(`cvDocuments/${uid}`).get()).data() || null;
const saveText = (uid, data) => db().doc(`cvText/${uid}`).set({ ...data, extractedAt: Date.now() });

// ----------------------------------------------------------- profile -----
const profileRef = (uid) => db().doc(`cvs/${uid}`);
async function saveProfile(uid, profile, photo) {
  const old = (await profileRef(uid).get()).data();
  await profileRef(uid).set({ profile, photo: photo || old?.photo || null, updatedAt: Date.now() });
}
const getProfile = async (uid) => (await profileRef(uid).get()).data() || null;
const setPhoto = (uid, photo) => profileRef(uid).update({ photo });

// ---------------------------------------------------------- baseline -----
const baseRef = (uid) => db().doc(`baselines/${uid}`);
const versionRef = (uid, v) => baseRef(uid).collection('versions').doc(String(v));

/** Load the skills of a version as an array. */
async function loadSkills(uid, v) {
  const snap = await versionRef(uid, v).collection('skills').get();
  return snap.docs.map((d) => d.data());
}

/**
 * Save a new baseline version. User decisions from the previous version are
 * carried forward: skills they added themselves, and confirm / remove /
 * correct choices on skills with the same standardised name.
 */
async function createVersion(uid, { skills, stats, engine, document }) {
  const root = (await baseRef(uid).get()).data();
  const v = (root?.versions || 0) + 1;
  let carried = [];
  if (root?.currentVersion) {
    const prev = await loadSkills(uid, root.currentVersion);
    const userByKey = new Map(prev.filter((s) => s.user).map((s) => [s.key, s.user]));
    for (const s of skills) if (userByKey.has(s.key)) s.user = userByKey.get(s.key);
    const keys = new Set(skills.map((s) => s.key));
    carried = prev.filter((s) => s.origin === 'user' && !keys.has(s.key));
  }
  const all = [...skills, ...carried].map((s) => ({ ...s, baselineVersion: v }));

  const writes = [];
  let batch = db().batch();
  all.forEach((s, i) => {
    batch.set(versionRef(uid, v).collection('skills').doc(s.id), s);
    if ((i + 1) % 400 === 0) {
      writes.push(batch.commit());
      batch = db().batch();
    }
  });
  batch.set(versionRef(uid, v), {
    version: v,
    createdAt: Date.now(),
    document,
    stats,
    engine,
  });
  batch.set(baseRef(uid), { currentVersion: v, versions: v, updatedAt: Date.now() });
  writes.push(batch.commit());
  await Promise.all(writes);
  return v;
}

async function getBaseline(uid) {
  const root = (await baseRef(uid).get()).data();
  if (!root?.currentVersion) return null;
  const [meta, skills] = await Promise.all([versionRef(uid, root.currentVersion).get(), loadSkills(uid, root.currentVersion)]);
  return { ...meta.data(), skills };
}

async function currentSkillRef(uid, id) {
  const root = (await baseRef(uid).get()).data();
  if (!root?.currentVersion) return null;
  return versionRef(uid, root.currentVersion).collection('skills').doc(id);
}

async function addSkill(uid, rec) {
  const root = (await baseRef(uid).get()).data();
  if (!root?.currentVersion) return false;
  await versionRef(uid, root.currentVersion).collection('skills').doc(rec.id).set({ ...rec, baselineVersion: root.currentVersion });
  return true;
}

// -------------------------------------------------------------- wipe -----
async function deleteCollection(ref) {
  const snap = await ref.get();
  let batch = db().batch();
  let n = 0;
  for (const d of snap.docs) {
    batch.delete(d.ref);
    if (++n % 400 === 0) {
      await batch.commit();
      batch = db().batch();
    }
  }
  await batch.commit();
}

/** Delete the CV and everything derived from it. */
async function wipeCv(uid) {
  const doc = await getDocument(uid);
  if (doc?.storagePath) await bucket().file(doc.storagePath).delete({ ignoreNotFound: true }).catch(() => {});
  await bucket().deleteFiles({ prefix: `cv-originals/${uid}/` }).catch(() => {});
  const versions = await baseRef(uid).collection('versions').get();
  for (const v of versions.docs) {
    await deleteCollection(v.ref.collection('skills'));
    await v.ref.delete();
  }
  await Promise.all(
    [baseRef(uid), db().doc(`cvDocuments/${uid}`), db().doc(`cvText/${uid}`), profileRef(uid), jobRef(uid)].map((r) => r.delete())
  );
  await wipeJobs(uid);
}

/**
 * Jobs are matched FROM the CV - no CV, no jobs. Clears the job feed (and its
 * cached matches / build job), shortlisted jobs with their ATS checklists and
 * learning plans, and the countdown skills that were added for a job. Skills
 * the user chose themselves (no vacancyId) and their goal are kept.
 */
async function wipeJobs(uid) {
  const opp = db().doc(`opportunities/${uid}`);
  await deleteCollection(opp.collection('matches'));
  const [plans, learning] = await Promise.all([
    db().collection('jobPlans').where('uid', '==', uid).get(),
    db().collection('learningPlans').where('userId', '==', uid).get(),
  ]);
  await Promise.all([...plans.docs, ...learning.docs].map((d) => d.ref.delete()));
  await Promise.all([opp.delete(), db().doc(`opportunityJobs/${uid}`).delete()]);
  const user = db().doc(`users/${uid}`);
  const snap = await user.get();
  if (snap.exists) {
    await user.set({ shortlist: [], chasing: (snap.get('chasing') || []).filter((c) => !c.vacancyId) }, { merge: true });
  }
}

module.exports = {
  setJob,
  getJob,
  saveOriginal,
  setDocument,
  getDocument,
  saveText,
  saveProfile,
  getProfile,
  setPhoto,
  createVersion,
  getBaseline,
  currentSkillRef,
  addSkill,
  wipeCv,
  FieldValue,
};
