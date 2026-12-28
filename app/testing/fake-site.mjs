// Runs the real src/past.js against an invented Jira and Confluence, with no network and no Forge install.
// Only @forge/api is replaced. Forge's bundler resolves './asof' without an extension; Node needs it spelled out.
import { registerHooks } from 'node:module';

let site = { tickets: {}, found: [], pages: {} };
export const setSite = (next) => { site = { tickets: {}, found: [], pages: {}, ...next }; };

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

const pageOf = (items = [], searchParams) => {
  const start = Number(searchParams.get('startAt') ?? 0);
  const limit = searchParams.has('maxResults') ? Number(searchParams.get('maxResults')) : 100;
  return { slice: items.slice(start, start + limit), total: items.length };
};

const requestJira = async (url) => {
  const { pathname, searchParams } = new URL(url, 'https://jira.invalid');
  if (pathname === '/rest/api/3/status') return reply([]);
  if (pathname === '/rest/api/3/search/jql') return reply({ issues: site.found.map((key) => ({ key })) });
  const [, key, list] = pathname.match(/^\/rest\/api\/3\/issue\/([^/]+)(?:\/(\w+))?$/);
  const ticket = site.tickets[key];
  if (!ticket) return reply({}, 404);
  if (list === 'changelog') {
    const { slice, total } = pageOf(ticket.histories, searchParams);
    return reply({ values: slice, total });
  }
  if (list === 'comment') {
    const { slice, total } = pageOf(ticket.comments, searchParams);
    return reply({ comments: slice, total });
  }
  return reply({ key, fields: ticket.fields });
};

// Versions come in pages of the requested size, each naming the next by a cursor, as Confluence's v2 API does.
const requestConfluence = async (url) => {
  const { pathname, searchParams } = new URL(url, 'https://confluence.invalid');
  const [, id, list] = pathname.match(/^\/wiki\/api\/v2\/pages\/(\d+)(\/versions)?$/);
  const page = site.pages[id];
  if (!page) return reply({}, 404);
  if (!list) {
    const version = Number(searchParams.get('version'));
    return reply({ title: `Title ${version}`, body: { storage: { value: `<p>Text ${version}</p>` } } });
  }
  const from = Number(searchParams.get('cursor')?.replace('at=', '') ?? 0);
  if (page.failsAt !== undefined && from >= page.failsAt) return reply({}, 500);
  const to = from + Number(searchParams.get('limit'));
  const next = to < page.versions.length ? `${pathname}?limit=250&cursor=${encodeURIComponent(`at=${to}`)}` : undefined;
  return reply({ results: page.versions.slice(from, to), _links: { next } });
};

globalThis.fakeForge = {
  default: { asUser: () => ({ requestJira, requestConfluence }) },
  route: (parts, ...values) => parts.reduce((url, part, i) => `${url}${encodeURIComponent(values[i - 1])}${part}`),
};

registerHooks({
  resolve: (name, context, next) => {
    if (name === '@forge/api') return { url: 'data:text/javascript,export default globalThis.fakeForge.default; export const route = globalThis.fakeForge.route;', shortCircuit: true };
    return next(name === './asof' ? './asof.js' : name, context);
  },
});

export const past = await import('../src/past.js');
