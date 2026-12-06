/**
 * Baseline routes ("What do you already know?"). Firebase ID token required.
 *
 *   GET   /baseline                -> { baseline: null | { version, createdAt, document, stats, skills[] } }
 *   POST  /baseline/skills         { name, category, note? } -> add a USER-REPORTED skill
 *                                  (attributionStatus "User reported", never validated)
 *   PATCH /baseline/skills/:id     { action, ... } where action is:
 *        "confirm"   user says: yes, I have this
 *        "unconfirm" undo that
 *        "correct"   { name?, description?, category? } - the user's correction is
 *                    stored next to the original (original kept for audit)
 *        "remove"    hide it from their baseline (kept for audit, restorable)
 *        "restore"   undo remove
 *
 * User actions never change validationStatus - only an assessment can.
 */
const crypto = require('crypto');
const express = require('express');
const store = require('./engine/store');
const { CATEGORIES, slug } = require('./engine/baseline');
const { authed, HttpError } = require('./http');

const router = express.Router();
const clean = (s, n) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, n);
const category = (c) => CATEGORIES.find((x) => x.toLowerCase() === String(c || '').toLowerCase());

router.get('/', authed(async (req, res) => res.json({ baseline: await store.getBaseline(req.uid) })));

router.post('/skills', authed(async (req, res) => {
  const name = clean(req.body?.name, 80);
  if (!name) throw new HttpError(400, 'Please type the skill.');
  const cat = category(req.body?.category) || 'Practical';
  const base = await store.getBaseline(req.uid);
  if (!base) throw new HttpError(404, 'Please upload your CV first.');
  const key = slug(name);
  if (base.skills.some((s) => (s.user?.corrected?.key || s.key) === key && !s.user?.removed)) {
    throw new HttpError(409, 'That skill is already in your baseline.');
  }
  const note = clean(req.body?.note, 240);
  await store.addSkill(req.uid, {
    id: crypto.randomUUID(),
    origin: 'user',
    name,
    key,
    description: note || '',
    primaryCategory: cat,
    secondaryCategories: [],
    evidence: note ? [{ type: 'User reported', quote: note, section: 'Added by you', line: 0 }] : [],
    evidenceTypes: ['User reported'],
    evidenceStrength: 'Insufficient',
    proficiency: 'Not established',
    proficiencyJustification: 'Added by you - not yet assessed.',
    proficiencySource: 'Self-reported',
    transferability: 'Moderate',
    transferabilityNote: '',
    attributionStatus: 'User reported',
    validationStatus: 'Not assessed',
    extractedAt: Date.now(),
    user: { confirmed: true, at: Date.now() },
  });
  res.json({ baseline: await store.getBaseline(req.uid) });
}));

router.patch('/skills/:id', authed(async (req, res) => {
  const ref = await store.currentSkillRef(req.uid, req.params.id);
  const snap = ref && (await ref.get());
  if (!snap?.exists) throw new HttpError(404, 'Skill not found.');
  const user = { ...(snap.get('user') || {}), at: Date.now() };
  const action = String(req.body?.action || '');

  if (action === 'confirm') user.confirmed = true;
  else if (action === 'unconfirm') user.confirmed = false;
  else if (action === 'remove') user.removed = true;
  else if (action === 'restore') user.removed = false;
  else if (action === 'correct') {
    const name = clean(req.body?.name, 80) || snap.get('name');
    user.corrected = {
      name,
      key: slug(name),
      description: req.body?.description !== undefined ? clean(req.body.description, 240) : snap.get('description'),
      primaryCategory: category(req.body?.category) || snap.get('primaryCategory'),
      at: Date.now(),
    };
    user.confirmed = true;
  } else throw new HttpError(400, 'Unknown action.');

  await ref.update({ user });
  res.json({ baseline: await store.getBaseline(req.uid) });
}));

module.exports = router;
