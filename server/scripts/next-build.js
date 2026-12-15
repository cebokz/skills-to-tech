/**
 * Next-build helper - THIS COMPUTER ONLY (server/scripts is never deployed).
 *   node server/scripts/next-build.js
 * Answers only the server routes that are written but not deployed yet, so they can be tried in
 * Expo Go (src/lib/api.js `nextBuild: true`). Everything else is refused: the app keeps using the
 * live server. Same sign-in checks, same database as the live server.
 * After the deploy: empty WAITING and drop `nextBuild` in the app.
 */
const express = require('express');
const { app } = require('../index');

const WAITING = [
  { method: 'DELETE', path: /^\/plan\/[^/]+\/courses\/[^/]+$/ }, // remove a course from a job
  { method: 'GET', path: /^\/cert-goals\/?$/ }, // free certs/badges someone is going for
  { method: 'PUT', path: /^\/cert-goals\/[^/]+$/ },
  { method: 'DELETE', path: /^\/cert-goals\/[^/]+$/ },
  { method: 'POST', path: /^\/cert-goals\/[^/]+\/certificate$/ }, // proof, AI-checked
  { method: 'GET', path: /^\/leaderboard\/?$/ }, // new scoring (certs 5, badges 3, courses 2)
  { method: 'GET', path: /^\/vouchers\/?$/ }, // free exam vouchers (VOUCHERS_FILE = a scan-vouchers.js --file result)
];

const gate = express();
gate.disable('x-powered-by');
gate.get('/health', (req, res) => res.json({ ok: true, nextBuild: true }));
gate.use((req, res, next) => (WAITING.some((w) => w.method === req.method && w.path.test(req.path)) ? next() : res.status(404).json({ error: 'Not part of the next build.' })));
gate.use(app);
const PORT = Number(process.env.PORT || 4000);
gate.listen(PORT, '0.0.0.0', () => console.log(`Next-build routes on port ${PORT}`));
