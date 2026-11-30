/**
 * The words a project's pages give us for its case study: a few paragraphs for the body (as the editor's HTML)
 * and a short list of key features. From a website, its About and Story sections and its "why choose us" list;
 * from a store listing, its description, whose bullet lines become the features. Pure, so it can be tested.
 */

export interface Story {
  /** Rich-text HTML for the body, or "" when nothing worth keeping was found. */
  body: string;
  features: string[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Text of an HTML fragment on one line. */
function plain(html: string): string {
  return decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const para = (text: string) => `<p>${esc(text)}</p>`;

interface Section {
  title: string;
  paragraphs: string[];
  /** Short h3/h4 headings inside the section: the items of a features or services grid. */
  items: string[];
}

/** The page's h2 sections, with their paragraphs and item headings, leaving out page furniture. */
function sectionsOf(html: string): { sections: Section[]; loose: string[] } {
  const body = html
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    // Not <header>, which many sites put around each section's heading, nor <form>, which some page builders
    // wrap the whole page in. A site's top bar holds no h2, so it never starts a section anyway.
    .replace(/<(footer|nav|aside)\b[\s\S]*?<\/\1>/gi, " ");
  const sections: Section[] = [];
  const loose: string[] = [];
  let current: Section | null = null;
  for (const m of body.matchAll(/<(h[1-4]|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const tag = m[1]!.toLowerCase();
    const text = plain(m[2]!);
    if (!text) continue;
    if (tag === "h2") {
      current = { title: text, paragraphs: [], items: [] };
      sections.push(current);
    } else if (tag === "p") {
      if (current) current.paragraphs.push(text);
      else loose.push(text);
    } else if ((tag === "h3" || tag === "h4") && current && text.length <= 60) {
      current.items.push(text);
    }
  }
  return { sections, loose };
}

const ABOUT = /\babout\b|who we are|our story|our mission|our vision|what we do|overview|introduction|our journey|history/i;
const FEATURES = /\bwhy\b|feature|benefit|service|solution|what we offer|offerings|choose|advantage|highlights/i;
/** Text that is never part of the story: legal lines, cookie notices, contact details. */
const NOISE = /cookie|copyright|©|all rights reserved|privacy policy|subscribe|newsletter|@[a-z0-9-]+\.[a-z]/i;

const MAX_BODY = 2400;

/** Joins blocks of HTML until the body would grow past MAX_BODY characters. */
function capped(blocks: string[]): string {
  let out = "";
  for (const b of blocks) {
    if (out.length + b.length > MAX_BODY) break;
    out += b;
  }
  return out;
}

/** The story a website tells about itself, from its home page HTML. */
export function siteStory(html: string): Story {
  const { sections, loose } = sectionsOf(html);
  const keep = (p: string) => p.length >= 40 && !NOISE.test(p);
  const blocks: string[] = [];
  for (const s of sections.filter((x) => ABOUT.test(x.title)).slice(0, 2)) {
    const paragraphs = s.paragraphs.filter(keep).slice(0, 4);
    if (paragraphs.length === 0) continue;
    blocks.push(`<h2>${esc(s.title)}</h2>`, ...paragraphs.map(para));
  }
  if (blocks.length === 0) {
    // No About section: the page's longest real paragraphs, in their own order.
    const all = [...loose, ...sections.flatMap((s) => s.paragraphs)].filter((p) => p.length >= 80 && !NOISE.test(p));
    const longest = new Set([...all].sort((a, b) => b.length - a.length).slice(0, 3));
    blocks.push(...all.filter((p) => longest.has(p)).map(para));
  }
  const grid = sections.find((s) => FEATURES.test(s.title) && s.items.length >= 3);
  const features = grid ? [...new Set(grid.items)].slice(0, 8) : [];
  return { body: capped(blocks), features };
}

/** A bullet line of a store description: •, -, *, ✓, ✔, ●, ▪, ►, ➤ or an emoji check, then the text. */
const BULLET = /^\s*(?:[•\-*✓✔●▪►➤◆★☑✅]|\d+[.)])\s+(.+)$/u;

/** The story a store listing tells: its description as paragraphs and lists; the bullet lines are also the features. */
export function storeStory(description: string): Story {
  const lines = decode(description.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim());
  const blocks: string[] = [];
  const features: string[] = [];
  let list: string[] = [];
  let text: string[] = [];
  const flushText = () => {
    if (text.length) blocks.push(para(text.join(" ")));
    text = [];
  };
  const flushList = () => {
    if (list.length) blocks.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const line of lines) {
    const bullet = line.match(BULLET)?.[1]?.trim();
    if (bullet) {
      flushText();
      list.push(bullet);
      if (bullet.length <= 80 && features.length < 10) features.push(bullet.replace(/[.:;]$/, ""));
    } else if (!line) {
      flushText();
      flushList();
    } else {
      flushList();
      text.push(line);
    }
  }
  flushText();
  flushList();
  return { body: capped(blocks), features };
}
