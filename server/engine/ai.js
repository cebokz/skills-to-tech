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

async function chatJson(system, user, { maxTokens = 8000, timeoutMs = 150000 } = {}) {
  if (!process.env.DEEPSEEK_API_KEY) throw new AiUnavailableError('AI key missing');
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

module.exports = { chatJson, salvageJson, AiUnavailableError, model: () => process.env.DEEPSEEK_MODEL || 'deepseek-chat' };
