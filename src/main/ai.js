// AI providers: Claude (Anthropic SDK) and Gemini (Google GenAI SDK), both streamed.
const AnthropicMod = require('@anthropic-ai/sdk');
const { GoogleGenAI } = require('@google/genai');

const Anthropic = AnthropicMod.default || AnthropicMod;
const active = new Map(); // requestId -> AbortController

// Models that accept server-side refusal fallbacks.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-sonnet-5-5']);

const CLAUDE_MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2' },
];
const GEMINI_MODELS = [
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
];

let clients = { key: {}, claude: null, gemini: null };

function claude(settings) {
  if (!settings.anthropicKey) throw new Error('Add your Claude API key in Settings → AI.');
  if (clients.key.claude !== settings.anthropicKey) {
    clients.claude = new Anthropic({ apiKey: settings.anthropicKey });
    clients.key.claude = settings.anthropicKey;
  }
  return clients.claude;
}

function gemini(settings) {
  if (!settings.geminiKey) throw new Error('Add your Gemini API key in Settings → AI.');
  if (clients.key.gemini !== settings.geminiKey) {
    clients.gemini = new GoogleGenAI({ apiKey: settings.geminiKey });
    clients.key.gemini = settings.geminiKey;
  }
  return clients.gemini;
}

const providerOf = (model) => (/^gemini|^gemma|^learnlm/i.test(model) ? 'gemini' : 'claude');

function parseDataUrl(url) {
  const m = /^data:([^;]+);base64,(.*)$/.exec(url || '');
  return m ? { mime: m[1], data: m[2] } : null;
}

function toClaudeMessages(messages) {
  return messages
    .filter((m) => m.content || (m.images && m.images.length))
    .map((m) => {
      if (!m.images || !m.images.length || m.role !== 'user') return { role: m.role, content: m.content };
      const blocks = m.images
        .map(parseDataUrl)
        .filter(Boolean)
        .map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } }));
      blocks.push({ type: 'text', text: m.content || 'Describe this image.' });
      return { role: 'user', content: blocks };
    });
}

function toGeminiContents(messages) {
  return messages
    .filter((m) => m.content || (m.images && m.images.length))
    .map((m) => {
      const parts = [];
      for (const img of (m.images || []).map(parseDataUrl).filter(Boolean)) {
        parts.push({ inlineData: { mimeType: img.mime, data: img.data } });
      }
      if (m.content) parts.push({ text: m.content });
      return { role: m.role === 'assistant' ? 'model' : 'user', parts };
    });
}

/**
 * Stream a completion. send(type, payload) emits 'chunk' | 'done' | 'error'.
 * opts: { model, system, messages:[{role, content, images?}], effort?, webSearch? }
 */
async function stream(id, opts, settings, send) {
  const controller = new AbortController();
  active.set(id, controller);
  const model = opts.model || settings.aiModel || 'claude-opus-5-5';
  const system = opts.system || settings.aiSystemPrompt || undefined;
  const webSearch = opts.webSearch ?? settings.aiWebSearch;
  let full = '';
  try {
    if (providerOf(model) === 'gemini') {
      const ai = gemini(settings);
      const config = { abortSignal: controller.signal };
      if (system) config.systemInstruction = system;
      if (webSearch) config.tools = [{ googleSearch: {} }];
      const result = await ai.models.generateContentStream({
        model,
        contents: toGeminiContents(opts.messages),
        config,
      });
      for await (const chunk of result) {
        if (controller.signal.aborted) break;
        const text = chunk.text;
        if (text) {
          full += text;
          send('chunk', { id, text });
        }
      }
    } else {
      const client = claude(settings);
      const params = {
        model,
        max_tokens: 64000,
        messages: toClaudeMessages(opts.messages),
        output_config: { effort: opts.effort || settings.aiEffort || 'low' },
      };
      if (model.startsWith('claude-haiku-4') || model.startsWith('claude-3')) delete params.output_config;
      if (system) params.system = system;
      if (webSearch) params.tools = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }];
      if (FALLBACK_MODELS.has(model)) {
        params.betas = ['server-side-fallback-2026-07-01'];
        params.fallbacks = 'default';
      }
      const s = client.beta.messages.stream(params, { signal: controller.signal });
      for await (const event of s) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          full += event.delta.text;
          send('chunk', { id, text: event.delta.text });
        }
      }
      const final = await s.finalMessage();
      if (final.stop_reason === 'refusal') {
        const note = '\n\n_The model declined this request._';
        full += note;
        send('chunk', { id, text: note });
      } else if (final.stop_reason === 'max_tokens') {
        send('chunk', { id, text: '\n\n_(response truncated)_' });
      }
    }
    send('done', { id, text: full });
  } catch (e) {
    if (controller.signal.aborted || e?.name === 'AbortError' || /aborted/i.test(e?.message || '')) {
      send('done', { id, text: full, cancelled: true });
    } else {
      send('error', { id, error: friendlyError(e, model) });
    }
  } finally {
    active.delete(id);
  }
}

function friendlyError(e, model) {
  const status = e?.status;
  const msg = e?.error?.error?.message || e?.message || String(e);
  if (status === 401 || /api key not valid|invalid x-api-key|API_KEY_INVALID/i.test(msg)) return 'Your API key was rejected. Check it in Settings → AI.';
  if (status === 404 || /not found/i.test(msg)) return `Model "${model}" isn't available for your key. Open Settings → AI and refresh the model list.\n\n${msg}`;
  if (status === 429) return 'Rate limited by the provider. Wait a moment and try again.';
  return msg;
}

function cancel(id) {
  active.get(id)?.abort();
}

async function complete(opts, settings) {
  let text = '';
  let err = null;
  await stream('once-' + Date.now(), opts, settings, (type, p) => {
    if (type === 'done') text = p.text;
    if (type === 'error') err = p.error;
  });
  if (err) throw new Error(err);
  return text;
}

async function models(settings) {
  const out = { claude: [...CLAUDE_MODELS], gemini: [...GEMINI_MODELS] };
  if (settings.anthropicKey) {
    try {
      const list = [];
      for await (const m of claude(settings).models.list()) list.push({ id: m.id, name: m.display_name || m.id });
      if (list.length) out.claude = list;
    } catch {}
  }
  if (settings.geminiKey) {
    try {
      const list = [];
      const pager = await gemini(settings).models.list();
      for await (const m of pager) {
        const actions = m.supportedActions || [];
        if (actions.length && !actions.includes('generateContent')) continue;
        const id = (m.name || '').replace(/^models\//, '');
        if (!/^gemini/i.test(id) || /embedding|tts|image|audio|live/i.test(id)) continue;
        list.push({ id, name: m.displayName || id });
      }
      if (list.length) out.gemini = list;
    } catch {}
  }
  return out;
}

module.exports = { stream, cancel, complete, models, providerOf, CLAUDE_MODELS, GEMINI_MODELS };
