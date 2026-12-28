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
