// A file sent in chat: saved to the mentor's "Chat Docs" Drive folder, then sent as a message with its link.
import { json, sameOrigin } from '../lib/auth.js';
import { deliver, thread, who } from './chat.js';

const LIMIT = 4 * 1024 * 1024; // The server accepts a little over this.
const TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export const uploadsReady = () => Boolean(process.env.CHAT_UPLOAD_URL && process.env.CHAT_UPLOAD_SECRET);

async function toDrive({ name, type, bytes, mentee }) {
  const res = await fetch(process.env.CHAT_UPLOAD_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: process.env.CHAT_UPLOAD_SECRET, name, type, mentee, data: bytes.toString('base64') }),
    signal: AbortSignal.timeout(45_000),
  });
  const { url } = await res.json();
  if (!url) throw new Error('not_saved');
  return url;
}

export async function POST(request, { save = toDrive, mail, push } = {}) {
  const user = who(request);
  if (!user) return json(401, { error: 'signed_out' });
  if (!sameOrigin(request)) return json(403, { error: 'forbidden' });
  if (!uploadsReady()) return json(503, { error: 'not_set_up' });
  const params = new URL(request.url, 'https://daybook.invalid').searchParams;
  const name = (params.get('name') ?? '').replace(/[\u0000-\u001f/\\]+/g, ' ').trim().slice(-150);
  const type = TYPES[name.split('.').pop().toLowerCase()];
  if (!type) return json(415, { error: 'type' });
  const chat = thread(user, params.get('course'));
  if (!chat) return json(404, { error: 'no_chat' });
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length) return json(400, { error: 'bad_request' });
  if (bytes.length > LIMIT) return json(413, { error: 'too_big' });
  const about = Number(params.get('about')) || null;
  if (about !== null && !(Number.isInteger(about) && about > 0 && about < 100)) return json(400, { error: 'bad_request' });
  const store = async () => {
    const url = await save({ name, type, bytes, mentee: chat.email });
    if (!/^https:\/\/drive\.google\.com\/[^\s]+$/.test(url)) throw new Error('bad_link');
    return { text: `${name}\n${url}`, preview: `📎 ${name}` };
  };
  try {
    // One of several for the same message: only saved here, and sent by /api/chat once they are all in.
    if (params.has('hold')) return json(200, { text: (await store()).text });
    return await deliver(user, chat, about, store, { mail, push });
  } catch (error) {
    console.error('upload', error.message);
    return json(502, { error: 'unknown' });
  }
}
