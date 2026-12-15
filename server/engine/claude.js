/**
 * Claude client for the recruiter dashboard's AI job matching
 * (server/recruiter-match.js). Key: ANTHROPIC_API_KEY in server/.env.
 *
 *   claudeJson({ system, user, schema, effort, maxTokens }) -> parsed object
 *     - structured output: output_config.format json_schema (always valid JSON)
 *     - refusal fallbacks ON (server-side "default" mode): if a request is
 *       declined by a safety classifier, the API re-runs it on a fallback model
 *       inside the same call; a refusal of the whole chain throws.
 *     - the SDK retries network errors / 429 / 5xx itself (maxRetries 2).
 *
 * PRIVACY: our privacy policy names DeepSeek as the AI provider for CVs. This
 * module must only ever receive DE-IDENTIFIED candidate data (no name, email,
 * phone, ID number, links) until the policy also names Anthropic.
 */
const Anthropic = require('@anthropic-ai/sdk').default;

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5'; // deep checks (quality)
const FAST_MODEL = process.env.CLAUDE_FAST_MODEL || 'claude-haiku-5-5'; // reading jobs + ranking the long list (owner chose cost, 2026-12-13)
let client;
const getClient = () => (client ||= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 120000, maxRetries: 2 }));

class ClaudeError extends Error {}

async function claudeJson({ system, user, schema, effort = 'medium', maxTokens = 8000, model = MODEL, cacheSystem = false }) {
  if (!process.env.ANTHROPIC_API_KEY) throw new ClaudeError('AI matching is not set up (ANTHROPIC_API_KEY missing).');
  let res;
  try {
    // refusal fallbacks are server-side for Opus; Haiku has none (a refusal just throws below)
    const fallback = model === FAST_MODEL ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
    res = await getClient().beta.messages.create({
      model,
      max_tokens: maxTokens,
      ...fallback,
      // cacheSystem: the same job checklist is sent with every batch -> cached reads cost ~10%
      system: cacheSystem ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format: { type: 'json_schema', schema } },
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ClaudeError('The AI key was rejected - check ANTHROPIC_API_KEY.');
    if (e instanceof Anthropic.RateLimitError) throw new ClaudeError('The AI is busy right now - please try again in a minute.');
    if (e instanceof Anthropic.APIError) throw new ClaudeError(`AI error ${e.status ?? ''}: ${e.message}`.trim());
    throw new ClaudeError(`Could not reach the AI: ${e.message}`);
  }
  if (res.stop_reason === 'refusal') throw new ClaudeError('The AI declined this request.');
  if (res.stop_reason === 'max_tokens') throw new ClaudeError('The AI answer was cut off - try a shorter job description.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try {
    return { data: JSON.parse(text), usage: res.usage, model: res.model || model };
  } catch {
    throw new ClaudeError('The AI returned an unreadable answer - please try again.');
  }
}

module.exports = { claudeJson, ClaudeError, MODEL, FAST_MODEL };
