// Turns a tree of Drive folders into a course: tracks > days > files.
// `listChildren(folderId)` is injected so this file knows nothing about HTTP.

const FOLDER = 'application/vnd.google-apps.folder';
const SHORTCUT = 'application/vnd.google-apps.shortcut';
const MAX_DEPTH = 4;

const isFolder = (item) => item.mimeType === FOLDER;
// A folder or file whose name starts with a lock is for the mentor only.
const isLocked = (item) => /^\s*🔒/u.test(item.name);

// Shortcuts behave like the thing they point to.
function resolve(item) {
  const target = item.shortcutDetails;
  if (item.mimeType !== SHORTCUT || !target) return item;
  return { ...item, id: target.targetId, mimeType: target.targetMimeType };
}

export function parseDay(name) {
  const match = name.match(/\bday[\s_-]*0*(\d{1,3})(?:\s*(?:-|–|to|&)\s*(?:day\s*)?0*(\d{1,3})\b)?/i);
  if (!match) return null;
  let rest = name.slice(match.index + match[0].length);
  let date = '';
  rest = rest.replace(/\(([^)]*\d[^)]*)\)/, (_, inner) => ((date = inner.trim()), ''));
  return {
    n: Number(match[1]),
    to: match[2] ? Number(match[2]) : null,
    date,
    title: rest.replace(/^[\s:.,_–—-]+|[\s:_–—-]+$/g, ''),
  };
}

const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';

// "Monday, 28 December, 11:30 AM IST" as a timestamp. Times are India time; without one, the day ends at 11:59 PM.
function parseDue(text, made = Date.now()) {
  const found = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?(?:\s+(\d{4}))?/i);
  if (!found) return null;
  const [, day, month, year] = found;
  const time = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b/i);
  const hour = time ? (Number(time[1]) % 12) + (time[3].toLowerCase() === 'p' ? 12 : 0) : 23;
  const minute = time ? Number(time[2] ?? 0) : 59;
  const at = (y) => Date.UTC(y, MONTHS.indexOf(month.toLowerCase()) / 3, Number(day), hour, minute) - 330 * 60_000;
  // Without a year, take the first such date after the assignment was made (allowing a week of backdating).
  const from = new Date(made).getUTCFullYear();
  const stamp = year ? at(Number(year)) : [from, from + 1].map(at).find((t) => t > new Date(made).getTime() - 7 * 86_400_000);
  return new Date(stamp).toISOString();
}

// An assignment's Drive description: a "Due …" line, "• step | note" lines, and anything else as a note.
export function parseBrief(description = '', made) {
  const brief = { due: null, steps: [], notes: [] };
  for (const line of description.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const step = line.match(/^[•*-]\s*(.+)$/)?.[1];
    const due = !brief.due && /^due\b/i.test(line) ? parseDue(line, made) : null;
    if (step) {
      const [title, ...note] = step.split('|').map((part) => part.trim());
      brief.steps.push({ title, note: note.join(' | ') });
    } else if (due) brief.due = due;
    else brief.notes.push(line);
  }
  return brief;
}

// An extra deck: "bonus" in the file's name or Drive description. It keeps its own named bar.
export const isBonus = ({ name, description = '' }) => [name, description].some((text) => /(^|[^a-z])bonus([^a-z]|$)/i.test(text));

// A file to read first: "important" in its Drive description or name.
export const isImportant = ({ name, description = '' }) => [name, description].some((text) => /(^|[^a-z])important([^a-z]|$)/i.test(text));

export function kindOf({ name, mimeType: mime = '', description }) {
  if (/^(video|audio)\//.test(mime)) return 'recording';
  if (isBonus({ name, description })) return 'other';
  if (/(^|[^a-z])assignment([^a-z]|$)/i.test(name)) return 'assignment';
  if (/presentation|powerpoint/.test(mime) || /\.(pptx?|key)$/i.test(name)) return 'slides';
  if (mime === 'application/pdf') return /\b(notes?|transcript|summary)\b/i.test(name) ? 'notes' : 'slides';
  if (/document|msword|^text\//.test(mime)) return 'notes';
  return 'other';
}

// "Call [A & B] – 2026/12/25 10:31 IST – Notes by Gemini" is unreadable in a list.
export function displayName(name) {
  const gemini = name.match(/(\d{4}\/\d{2}\/\d{2})[^–-]*[–-]\s*(Notes by Gemini|Recording|Transcript)/i);
  if (gemini) return /notes/i.test(gemini[2]) ? 'Session notes' : `Session ${gemini[2].toLowerCase()}`;
  return name.replace(/\.(pptx?|pdf|docx?|key|mp4|mov|m4a|mp3|md|txt|xlsx?)$/i, '');
}

const toFile = (item, group = '') => ({
  id: item.id,
  name: displayName(item.name),
  fullName: item.name,
  kind: kindOf(item),
  ...(isBonus(item) && !/^(video|audio)\//.test(item.mimeType) && { bonus: true }),
  ...(isImportant(item) && { important: true }),
  mime: item.mimeType,
  group,
});

const ORDER = { slides: 0, notes: 1, assignment: 2, recording: 3, other: 4 };
const byKind = (a, b) => ORDER[a.kind] - ORDER[b.kind] || a.name.localeCompare(b.name, 'en', { numeric: true });

export async function buildCourse(root, listChildren) {
  const seen = new Set();

  async function read(folder, depth) {
    if (seen.has(folder.id) || depth > MAX_DEPTH) return { ...folder, files: [], folders: [] };
    seen.add(folder.id);
    const items = (await listChildren(folder.id)).map(resolve).filter((item) => !isLocked(item));
    return {
      ...folder,
      files: items.filter((item) => !isFolder(item)),
      folders: await Promise.all(items.filter(isFolder).map((child) => read(child, depth + 1))),
    };
  }

  const allFiles = (node, group = '') => [
    ...node.files.map((file) => toFile(file, group)),
    ...node.folders.flatMap((child) => allFiles(child, child.name)),
  ];

  const tracks = [];
  const extras = [];
  const assignments = [];
  const todos = [];

  // In an "Assignments" folder, each file or subfolder is one assignment, newest first.
  // Its number counts up in the order they were made.
  const assigned = (node) => [
    ...node.folders.map((child) => ({ item: child, name: child.name, files: allFiles(child).sort(byKind) })),
    ...node.files.map((file) => ({ item: file, name: displayName(file.name), files: [toFile(file)] })),
  ].sort((a, b) => String(a.item.createdTime).localeCompare(String(b.item.createdTime)))
    .map(({ item, name, files }, i) => ({ id: item.id, number: i + 1, name, given: item.createdTime, ...parseBrief(item.description, item.createdTime), files }))
    .reverse();

  function walk(node) {
    const days = new Map();
    const add = (day, files) => {
      const key = day.to ? `${day.n}-${day.to}` : String(day.n);
      const entry = days.get(key) ?? { key, ...day, files: [] };
      entry.title ||= day.title;
      entry.date ||= day.date;
      entry.description ||= day.description;
      entry.folder ||= day.folder;
      entry.files.push(...files);
      days.set(key, entry);
    };

    const others = [];
    for (const folder of node.folders) {
      if (/^assignments?$/i.test(dateless(folder.name).trim())) {
        assignments.push(...assigned(folder));
        continue;
      }
      if (/^(things to do|ttd)$/i.test(dateless(folder.name).trim())) {
        // Newest first: the latest list is the one to work on.
        todos.push(...[...folder.folders, ...folder.files]
          .sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)))
          .map((item) => (item.folders
            ? { name: item.name, description: item.description ?? '', files: allFiles(item).sort(byKind) }
            : { name: displayName(item.name), description: item.description ?? '', files: [toFile(item)] })));
        continue;
      }
      const day = parseDay(folder.name);
      if (day) add({ ...day, description: folder.description ?? '', folder: folder.id }, allFiles(folder));
      else others.push(folder);
    }
    for (const file of node.files) {
      const day = parseDay(file.name);
      // A loose file names its day, but its own name is not the day's title.
      if (day) add({ ...day, title: '', date: '', description: '' }, [toFile(file)]);
      else extras.push(toFile(file, node === tree ? '' : node.name));
    }

    if (days.size) {
      const sorted = [...days.values()].sort((a, b) => a.n - b.n || (a.to ?? 0) - (b.to ?? 0));
      for (const day of sorted) day.files.sort(byKind);
      tracks.push({ id: node.id, name: node.name, days: sorted });
    }
    others.forEach(walk);
  }

  const tree = await read(root, 0);
  walk(tree);
  tracks.sort((a, b) => dateless(b.name).localeCompare(dateless(a.name)));
  return { id: root.id, name: root.name, tracks, todos, assignments, extras: extras.sort(byKind) };
}

const dateless = (name) => name.replace(/^[^\p{L}\p{N}]+/u, '');
