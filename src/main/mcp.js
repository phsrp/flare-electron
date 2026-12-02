// MCP servers: plug-ins that give the AI tools (files, GitHub, browser, databases…).
// Config uses the same format as Claude Desktop: { "mcpServers": { "name": { "command", "args", "env" } } }.
// Servers start on demand the first time you @mention them, and stay running until Flare quits.
const { Client } = require('@modelcontextprotocol/sdk/client');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

let config = {}; // name -> { command, args, env }
const conns = new Map(); // name -> Promise<{ client, tools }>

// Accepts the Claude Desktop shape, or just the inner { name: {...} } map.
function parse(json) {
  if (!json || !String(json).trim()) return {};
  const obj = JSON.parse(json);
  const servers = obj.mcpServers || obj;
  for (const [name, s] of Object.entries(servers)) {
    if (!/^[\w-]+$/.test(name)) throw new Error(`Server name "${name}" can only use letters, numbers, - and _.`);
    if (!s || typeof s.command !== 'string') throw new Error(`Server "${name}" needs a "command".`);
  }
  return servers;
}

function configure(servers) {
  const next = servers || {};
  for (const name of [...conns.keys()]) {
    if (JSON.stringify(next[name]) !== JSON.stringify(config[name])) close(name);
  }
  config = next;
}

function close(name) {
  const p = conns.get(name);
  conns.delete(name);
  if (p) p.then(({ client }) => client.close()).catch(() => {});
}

function names() {
  return Object.keys(config);
}

function connect(name) {
  if (conns.has(name)) return conns.get(name);
  const cfg = config[name];
  if (!cfg) return Promise.reject(new Error(`No MCP server named "${name}".`));
  const p = (async () => {
    const transport = new StdioClientTransport({ command: cfg.command, args: cfg.args || [], env: { ...process.env, ...(cfg.env || {}) }, stderr: 'ignore' });
    const client = new Client({ name: 'flare', version: '1.0.0' });
    await client.connect(transport);
    const tools = [];
    let cursor;
    do {
      const page = await client.listTools(cursor ? { cursor } : undefined);
      tools.push(...(page.tools || []));
      cursor = page.nextCursor;
    } while (cursor);
    return { client, tools };
  })();
  conns.set(name, p);
  p.catch(() => conns.delete(name));
  return p;
}

// Tools for the given servers, in Claude's tool format. Names become "server__tool".
async function toolsFor(serverNames) {
  const out = [];
  const errors = [];
  for (const name of serverNames) {
    try {
      const { tools } = await connect(name);
      for (const t of tools) {
        out.push({
          name: `${name}__${t.name}`.slice(0, 64),
          description: `[${name}] ${t.description || t.name}`.slice(0, 1024),
          input_schema: t.inputSchema && t.inputSchema.type === 'object' ? t.inputSchema : { type: 'object', properties: {} },
          eager_input_streaming: true,
          _readOnly: !!t.annotations?.readOnlyHint,
          _server: name,
          _tool: t.name,
          _title: t.annotations?.title || t.title || t.name,
        });
      }
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
    }
  }
  return { tools: out, errors };
}

// Run one tool. Returns { text, isError } for a tool_result block.
async function call(tool, input) {
  const { client } = await connect(tool._server);
  const res = await client.callTool({ name: tool._tool, arguments: input });
  const text = (res.content || [])
    .map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? c.resource?.text || `[resource ${c.resource?.uri}]` : `[${c.type}]`))
    .join('\n')
    .slice(0, 100000);
  return { text: text || (res.structuredContent ? JSON.stringify(res.structuredContent) : '(no output)'), isError: !!res.isError };
}

// Status for Settings: connect to every server and count its tools.
async function test() {
  const out = [];
  for (const name of names()) {
    try {
      const { tools } = await connect(name);
      out.push({ name, ok: true, tools: tools.map((t) => t.name) });
    } catch (e) {
      out.push({ name, ok: false, error: e.message });
    }
  }
  return out;
}

function shutdown() {
  for (const name of [...conns.keys()]) close(name);
}

module.exports = { parse, configure, names, toolsFor, call, test, shutdown };
