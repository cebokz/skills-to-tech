/**
 * Shared HTTP helpers for authenticated routes.
 *   authed(fn)  verifies the Firebase ID token (req.uid) and turns thrown
 *               HttpErrors into { error } JSON; anything else -> 500.
 */
const { getAuth } = require('firebase-admin/auth');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const authed = (fn) => async (req, res) => {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    try {
      req.uid = (await getAuth().verifyIdToken(token)).uid;
    } catch {
      throw new HttpError(401, 'Please log in again.');
    }
    await fn(req, res);
  } catch (e) {
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};

module.exports = { HttpError, authed };
