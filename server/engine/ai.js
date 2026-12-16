/**
 * DeepSeek client (OpenAI-compatible). Key: DEEPSEEK_API_KEY in server/.env.
 * chatJson(system, user, { maxTokens, timeoutMs }) -> parsed JSON object.
 * Retries up to 4 times (pauses 2s, 5s, 10s) on a network drop / 5xx / 429 /
 * unparseable JSON - a flaky connection shouldn't fail someone's CV.
 *
 * Cut-off replies: the model can only write ~8k tokens per reply, so a very
 * long CV can make it stop mid-JSON (finish_reason "length"). Retrying gives
 * the same cut-off, so instead we SALVAGE: keep every complete item written
 * before the cut (salvageJson) and mark the result `_truncated: true` so the
 * caller can be conservative about what is missing.
 */
const URL = 'https://api.deepseek.com/chat/completions';

class AiUnavailableError extends Error {}
/** The job feed's daily AI budget is used up (see budget below). */
class AiBudgetError extends AiUnavailableError {}

/**
 * SPENDING GUARD (owner 2026-12-16, after $2 went in 15 minutes: "make sure that doesn't happen
 * again"). Every reply's real token use is priced (DeepSeek Flash PEAK prices, so we over- not
 * under-count) and added to aiSpend/{SAST day}. Background JOB-FEED work (reading adverts,
 * comparing jobs: chatJson(..., { budget: 'jobs' })) stops for the day once that day's spend
 * passes AI_DAILY_CAP_USD; people keep the lists they have. CV reading and other things a person
 * is waiting for are never stopped. Normal day: ~$0.10-0.30.
 */
const DAILY_CAP = Number(process.env.AI_DAILY_CAP_USD) || 1;
const PRICE = { miss: 0.3, hit: 0.006, out: 1.2 }; // USD per 1M tokens, Flash peak (api-docs.deepseek.com, 2026-12-16)
const sastDay = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
let spend = { day: '', usd: 0, at: 0 };
const spendRef = (day) => require('firebase-admin/firestore').getFirestore().doc(`aiSpend/${day}`);
const usdOf = (u) =>
  ((u?.prompt_cache_miss_tokens ?? u?.prompt_tokens ?? 0) * PRICE.miss + (u?.prompt_cache_hit_tokens || 0) * PRICE.hit + (u?.completion_tokens || 0) * PRICE.out) / 1e6;
async function record(usage, budget) {
  const usd = usdOf(usage);
  if (!usd) return;
  const day = sastDay();
  if (spend.day !== day) spend = { day, usd: 0, at: 0 };
  spend.usd += usd;
  const { FieldValue } = require('firebase-admin/firestore');
  await spendRef(day)
    .set({ usd: FieldValue.increment(usd), [`by.${budget || 'other'}`]: FieldValue.increment(usd), calls: FieldValue.increment(1) }, { merge: true })
    .catch(() => {});
}
/** Today's spend so far (all servers together; read from the database at most every 20 s). */
async function spentToday() {
  const day = sastDay();
  if (spend.day !== day || Date.now() - spend.at > 20000) {
    const usd = (await spendRef(day).get().catch(() => null))?.get('usd') || 0;
    spend = { day, usd: Math.max(usd, spend.day === day ? spend.usd : 0), at: Date.now() };
  }
  return spend.usd;
}
const jobBudgetLeft = async () => (await spentToday()) < DAILY_CAP;

/**
 * Repairs JSON that was cut off mid-way: walks the text, remembers the last
 * point where an object or value inside an array had just been completed,
 * cuts there and closes every still-open array/object. Returns the parsed
 * object, or null if nothing usable was written.
 *   '{"skills":[{"a":1},{"a":2},{"a":'  ->  {"skills":[{"a":1},{"a":2}]}
 */
function salvageJson(text) {
  const stack = [];
  let inStr = false;
  let esc = false;
  let cut = null; // { at, stack }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      stack.pop();
      if (stack[stack.length - 1] === '[') cut = { at: i + 1, stack: [...stack] };
    }
  }
  if (!cut) return null;
  const closers = cut.stack.reverse().map((c) => (c === '[' ? ']' : '}')).join('');
  try {
    return JSON.parse(text.slice(0, cut.at) + closers);
  } catch {
    return null;
  }
}

async function chatJson(system, user, { maxTokens = 8000, timeoutMs = 150000, budget } = {}) {
  if (!process.env.DEEPSEEK_API_KEY) throw new AiUnavailableError('AI key missing');
  if (budget === 'jobs' && !(await jobBudgetLeft())) throw new AiBudgetError(`job-feed AI budget for today ($${DAILY_CAP}) is used up`);
  // a person's own job-list rebuilds: only a hard stop at 4x the cap (e.g. the same CV uploaded over and over)
  if (budget === 'user-jobs' && (await spentToday()) >= DAILY_CAP * 4) throw new AiBudgetError(`AI spend today passed $${DAILY_CAP * 4}`);
  // DeepSeek's JSON mode requires the word "json" in the prompt.
  if (!/json/i.test(system)) system += ' Respond with JSON only.';
  let lastErr;
  const pauses = [2000, 5000, 10000];
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, pauses[attempt - 1]));
    try {
      const res = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` },
        body: JSON.stringify({
          model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
          temperature: 0,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status >= 500 || res.status === 429) throw new Error(`DeepSeek ${res.status}`);
      if (!res.ok) throw new AiUnavailableError(`DeepSeek ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = await res.json();
      await record(data.usage, budget);
      const choice = data.choices[0];
      const content = choice.message.content || '';
      try {
        return JSON.parse(content);
      } catch (parseErr) {
        if (choice.finish_reason !== 'length') throw parseErr;
        const saved = salvageJson(content);
        if (!saved) throw parseErr;
        console.warn(`AI reply was cut off at ${content.length} chars; kept the complete items`);
        return Object.defineProperty(saved, '_truncated', { value: true, enumerable: false });
      }
    } catch (e) {
      if (e instanceof AiUnavailableError) throw e;
      lastErr = e;
      console.warn(`AI attempt ${attempt + 1} failed: ${e.message}`);
    }
  }
  throw new AiUnavailableError(lastErr?.message || 'AI request failed');
}

module.exports = { chatJson, salvageJson, AiUnavailableError, AiBudgetError, jobBudgetLeft, spentToday, DAILY_CAP, model: () => process.env.DEEPSEEK_MODEL || 'deepseek-chat' };
