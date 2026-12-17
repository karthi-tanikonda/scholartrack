import type { ResearchResource } from '../types';

function splitAuthors(authors: string): string[] {
  return authors
    .split(/,|;|\band\b/i)
    .map((a) => a.trim())
    .filter(Boolean);
}

function formatApaAuthors(authors: string): string {
  const list = splitAuthors(authors);
  if (list.length === 0) return 'Unknown';
  const formatted = list.map((name) => {
    const parts = name.split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts[parts.length - 1];
    const initials = parts
      .slice(0, -1)
      .map((p) => `${p[0]?.toUpperCase() || ''}.`)
      .join(' ');
    return `${last}, ${initials}`;
  });
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]}, & ${formatted[1]}`;
  return `${formatted.slice(0, -1).join(', ')}, & ${formatted[formatted.length - 1]}`;
}

function formatIeeeAuthors(authors: string): string {
  const list = splitAuthors(authors);
  if (list.length === 0) return 'Unknown';
  const formatted = list.map((name) => {
    const parts = name.split(/\s+/);
    if (parts.length === 1) return parts[0];
    const last = parts[parts.length - 1];
    const initials = parts
      .slice(0, -1)
      .map((p) => `${p[0]?.toUpperCase() || ''}.`)
      .join(' ');
    return `${initials} ${last}`;
  });
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]} and ${formatted[1]}`;
  return `${formatted.slice(0, -1).join(', ')}, and ${formatted[formatted.length - 1]}`;
}

export function formatCitation(
  paper: ResearchResource,
  style: 'IEEE' | 'APA' | 'BibTeX'
): string {
  const cleanTitle = paper.title.trim();
  const year = paper.year_published ?? 'n.d.';
  const authors = paper.authors?.trim() || 'Unknown Source';
  const url = paper.url.trim();

  if (style === 'IEEE') {
    return `${formatIeeeAuthors(authors)}, "${cleanTitle}," ${year}. [Online]. Available: ${url}`;
  }

  if (style === 'APA') {
    return `${formatApaAuthors(authors)} (${year}). ${cleanTitle}. Retrieved from ${url}`;
  }

  // BibTeX
  const firstAuthorLast =
    splitAuthors(authors)[0]?.split(/\s+/).pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') ||
    'source';
  const firstWord =
    cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)[0] || 'resource';
  const key = `${firstAuthorLast}${year}${firstWord}`.replace(/[^a-z0-9]/g, '');
  const entryType = paper.resource_type === 'Research Paper' ? 'article' : 'misc';
  const gapNote = paper.research_gap?.trim()
    ? `\n  note    = {Takeaway / Gap: ${paper.research_gap.replace(/[{}]/g, '')}},`
    : '';

  return `@${entryType}{${key},
  author  = {${authors}},
  title   = {${cleanTitle}},
  year    = {${year}},${gapNote}
  url     = {${url}}
}`;
}
