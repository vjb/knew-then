// Pure text helpers for the panel, kept free of UI Kit imports so they can be tested without Forge.

const trimUrl = (raw) => {
  let url = raw;
  while (/[.,;:!?]$/.test(url) || (url.endsWith(')') && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0))) {
    url = url.slice(0, -1);
  }
  return [url, raw.slice(url.length)];
};

export const linkLabel = (url) => {
  const ticket = url.match(/\/browse\/([A-Z][A-Z0-9_]*-\d+)(?:[/?#]|$)/);
  if (ticket) return ticket[1];
  const page = url.match(/\/pages\/\d+\/([^/?#]+)/);
  if (page) return decodeURIComponent(page[1]).replace(/\+/g, ' ');
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

export const linkParts = (line) => line.split(/(https?:\/\/\S+)/g).flatMap((part) => {
  if (!/^https?:\/\//.test(part)) return part ? [part] : [];
  const [url, rest] = trimUrl(part);
  return [...(url ? [{ url, label: linkLabel(url) }] : []), ...(rest ? [rest] : [])];
}).reduce((acc, item) => (
  typeof item === 'string' && typeof acc[acc.length - 1] === 'string'
    ? [...acc.slice(0, -1), acc[acc.length - 1] + item]
    : [...acc, item]
), []);

export const PAGE_PREVIEW = 400;
export const preview = (text) => `${text.slice(0, PAGE_PREVIEW).replace(/\s+\S*$/, '')}...`;

export const relatedDescription = (ticket) => {
  if (!ticket.description || ticket.comments.some((c) => c.text && c.isPerson)) return null;
  return ticket.description.length > PAGE_PREVIEW ? preview(ticket.description) : ticket.description;
};
