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

export function kindOf({ name, mimeType: mime = '' }) {
  if (/^(video|audio)\//.test(mime)) return 'recording';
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
  mime: item.mimeType,
  group,
});

const ORDER = { slides: 0, notes: 1, recording: 2, other: 3 };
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

  // In an "Assignments" or "Things to do" folder, each file or subfolder is one entry.
  const assigned = (node) => [
    ...node.folders.map((child) => ({ name: child.name, description: child.description ?? '', files: allFiles(child).sort(byKind) })),
    ...node.files.map((file) => ({ name: displayName(file.name), description: '', files: [toFile(file)] })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

  function walk(node) {
    const days = new Map();
    const add = (day, files) => {
      const key = day.to ? `${day.n}-${day.to}` : String(day.n);
      const entry = days.get(key) ?? { key, ...day, files: [] };
      entry.title ||= day.title;
      entry.date ||= day.date;
      entry.description ||= day.description;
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
      if (day) add({ ...day, description: folder.description ?? '' }, allFiles(folder));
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
