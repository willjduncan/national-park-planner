/** Small text edits to a markdown file's frontmatter that leave comments and key order alone. */

/** Set `key: value`, replacing the line if it exists, else inserting it before `before` (or at the end). */
export function setKey(markdown: string, key: string, value: string, before?: string): string {
  const end = markdown.indexOf('\n---', 3);
  if (!markdown.startsWith('---') || end < 0) throw new Error('file has no frontmatter');
  const lines = markdown.slice(0, end).split('\n');
  const at = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (at >= 0) lines[at] = `${key}: ${value}`;
  else {
    const b = before ? lines.findIndex((l) => l.startsWith(`${before}:`)) : -1;
    lines.splice(b >= 0 ? b : lines.length, 0, `${key}: ${value}`);
  }
  return lines.join('\n') + markdown.slice(end);
}

/** Read an inline list such as `photos: [a, b]`. */
export function getList(markdown: string, key: string): string[] {
  const m = markdown.match(new RegExp(`^${key}:\\s*\\[(.*?)\\]`, 'm'));
  return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}

/** "Devil's Garden" -> "devils-garden", "Pīpīwai" -> "pipiwai" */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘ʻ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Record a visit: adds the year and, on a first visit, marks the place visited and ranks it last. */
export function recordVisit(markdown: string, year: number, lastRank: number): string {
  const years = [...new Set([...getList(markdown, 'yearsVisited').map(Number), year])].sort((a, b) => a - b);
  let md = markdown;
  if (!/^visited: true/m.test(md)) md = setKey(md, 'visited', 'true', 'photos');
  if (!/^rank:/m.test(md)) md = setKey(md, 'rank', String(lastRank + 1), 'photos');
  return setKey(md, 'yearsVisited', `[${years.join(', ')}]`, 'photos');
}
