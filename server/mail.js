/**
 * Outgoing email (same SMTP settings as the sign-up codes in index.js:
 * SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM in server/.env).
 *
 *   const { sendMail, APP_NAME } = require('./mail');
 *   await sendMail({ to, subject, text, html })   // throws if sending fails
 */
const nodemailer = require('nodemailer');

const APP_NAME = process.env.APP_NAME || 'Skills to Tech';
// Two ways in to the mail server: SSL on 465 and STARTTLS on 587. The cloud
// server could not reach 465 (2026-12-05: CONNECT_TIMEOUT from Google Cloud,
// fine from a laptop), so if one way times out we try the other, and we
// remember the one that worked. Short timeouts: a send fails in seconds
// instead of hanging the request for 2 minutes.
const TIMEOUTS = { connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 20000 };
const ways = {};
function way(port) {
  const env = process.env;
  return (ways[port] ||= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    ...TIMEOUTS,
  }));
}
let order = [Number(process.env.SMTP_PORT || 465), Number(process.env.SMTP_PORT || 465) === 465 ? 587 : 465];
const CONNECT_ERRORS = new Set(['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EDNS']);

/** Send through whichever port works; throws the last error if neither does. */
async function deliver(message) {
  let last;
  for (const port of order) {
    try {
      const info = await way(port).sendMail(message);
      if (port !== order[0]) order = [port, ...order.filter((p) => p !== port)]; // use it first next time
      return info;
    } catch (e) {
      last = e;
      if (!CONNECT_ERRORS.has(e.code)) throw e; // a real refusal (bad address, auth) - don't retry
      console.warn(`[mail] port ${port} failed (${e.code}); trying the other port`);
    }
  }
  throw last;
}

const FOOTER_TEXT = `

You get these emails because you have a ${APP_NAME} account. To stop them, open the app: Settings -> Job emails.`;
const FOOTER_HTML = `<p style="color:#667085;font-size:12px;margin-top:24px">You get these emails because you have a ${APP_NAME} account. To stop them, open the app: Settings &rarr; Job emails.</p>`;

/** footer: add the "how to stop these emails" line (job alerts; not sign-up codes). */
async function sendMail({ to, subject, text, html, footer = false }) {
  if (!process.env.SMTP_HOST) throw new Error('SMTP is not configured');
  if (footer) {
    text = `${text}${FOOTER_TEXT}`;
    html = html && html.replace(/<\/div>\s*$/, `${FOOTER_HTML}</div>`);
  }
  return deliver({ from: process.env.MAIL_FROM, to, subject, text, html });
}

/** Escape text for an HTML email. */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

module.exports = { sendMail, esc, APP_NAME };
