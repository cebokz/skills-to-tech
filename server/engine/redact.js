/**
 * Privacy filter applied BEFORE any CV text is sent to the AI (spec 13, POPIA).
 *
 * redactSensitive(text)  removes characteristics that must never influence a
 *   skills baseline: lines declaring age / date of birth, gender, race,
 *   religion, disability, marital status, nationality, ID/passport numbers,
 *   health. Also SA ID numbers (13 digits) anywhere.
 * redactContact(text)    additionally masks emails, phone numbers and street
 *   addresses - used for the skills passes, which never need them.
 *
 * Lines are replaced (not deleted) so line numbers used for evidence
 * locations still match the original extracted text.
 */
const SENSITIVE_LINE =
  /^\s*(date of birth|d\.?o\.?b|birth ?date|age|gender|sex|race|ethnicity|ethnic group|population group|religion|faith|disability|disabled|health|marital status|married|nationality|citizenship|id (no|number)|identity number|passport( no| number)?|driver'?s licen[cs]e( no| number)?|criminal record)\b.*$/gim;
const SA_ID = /\b\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{7}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/g;
const ADDRESS_LINE = /^\s*(address|physical address|postal address|residential address|home address)\b.*$/gim;

function redactSensitive(text) {
  return text.replace(SENSITIVE_LINE, '[personal detail removed]').replace(SA_ID, '[id removed]');
}

function redactContact(text) {
  return redactSensitive(text)
    .replace(ADDRESS_LINE, '[address removed]')
    .replace(EMAIL, '[email removed]')
    .replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 9 ? '[phone removed]' : m));
}

module.exports = { redactSensitive, redactContact };
