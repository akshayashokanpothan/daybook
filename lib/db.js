// Saved accounts and work, in Postgres (Neon).
import { createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS people (email text PRIMARY KEY, name text, picture text, seen_at timestamptz NOT NULL DEFAULT now())',
  `CREATE TABLE IF NOT EXISTS submissions (id serial PRIMARY KEY, course text NOT NULL, email text NOT NULL, assignment text NOT NULL,
    url text NOT NULL, at timestamptz NOT NULL DEFAULT now(), feedback text, verdict text, reviewed_at timestamptz)`,
  'CREATE TABLE IF NOT EXISTS progress (course text NOT NULL, email text NOT NULL, kind text NOT NULL, item text NOT NULL, PRIMARY KEY (course, email, kind, item))',
  `CREATE TABLE IF NOT EXISTS messages (id serial PRIMARY KEY, mentee text NOT NULL, from_mentor boolean NOT NULL, body text NOT NULL,
    about int, at timestamptz NOT NULL DEFAULT now(), read_at timestamptz)`,
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS delivered_at timestamptz',
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS reminded_at timestamptz',
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS mentor_reaction text',
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS mentee_reaction text',
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to int',
  // The sender's own name for a message, so that one sent again after a lost connection is kept once.
  'ALTER TABLE messages ADD COLUMN IF NOT EXISTS client text',
  'CREATE UNIQUE INDEX IF NOT EXISTS messages_client ON messages (mentee, from_mentor, client)',
  'CREATE TABLE IF NOT EXISTS session_names (course text NOT NULL, item text NOT NULL, name text NOT NULL, PRIMARY KEY (course, item))',
  // The mentor's attendance: day is 'YYYY-MM-DD/UI', state is 'done' or 'missed'.
  'CREATE TABLE IF NOT EXISTS attendance (course text NOT NULL, day text NOT NULL, state text NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (course, day))',
  `CREATE TABLE IF NOT EXISTS extensions (course text NOT NULL, assignment text NOT NULL, asked timestamptz NOT NULL, was timestamptz NOT NULL,
    moved timestamptz, reason text NOT NULL, status text NOT NULL, PRIMARY KEY (course, assignment))`,
  // Each person's chat with Daybook Buddy: link is the session an answer points to, as "track/day".
  'CREATE TABLE IF NOT EXISTS buddy (id serial PRIMARY KEY, email text NOT NULL, mine boolean NOT NULL, body text NOT NULL, link text, label text, at timestamptz NOT NULL DEFAULT now())',
  // How many pictures came with a question. The pictures themselves are never kept.
  'ALTER TABLE buddy ADD COLUMN IF NOT EXISTS images int NOT NULL DEFAULT 0',
  // An example that Buddy drew, as the few lines of SVG text that describe it.
  'ALTER TABLE buddy ADD COLUMN IF NOT EXISTS drawing text',
  // What a mentee fills in on Profile. The phone number is the mentor's to set.
  'CREATE TABLE IF NOT EXISTS profiles (email text PRIMARY KEY, name text, address text, landmark text, pin text, phone text, at timestamptz)',
  'ALTER TABLE profiles ADD COLUMN IF NOT EXISTS goal text',
  'ALTER TABLE profiles ADD COLUMN IF NOT EXISTS dob text',
  'CREATE TABLE IF NOT EXISTS heartbeat (name text PRIMARY KEY, at timestamptz NOT NULL)',
  'CREATE TABLE IF NOT EXISTS announced (course text NOT NULL, item text NOT NULL, files text NOT NULL, changed timestamptz NOT NULL, sent boolean NOT NULL, PRIMARY KEY (course, item))',
  'CREATE TABLE IF NOT EXISTS devices (endpoint text PRIMARY KEY, email text NOT NULL, p256dh text NOT NULL, auth text NOT NULL, at timestamptz NOT NULL DEFAULT now())',
];

let run;
let ready;

// Tests swap in a local database.
export function useQuery(query) {
  run = query;
  ready = undefined;
}

// Every server that wakes up checks the tables. Once they match this list, that is one question instead of twenty.
async function prepare() {
  const mark = `schema:${createHash('sha256').update(SCHEMA.join(';')).digest('hex').slice(0, 16)}`;
  const done = await run('SELECT 1 FROM heartbeat WHERE name = $1', [mark]).catch(() => []);
  if (done.length) return;
  for (const statement of SCHEMA) await run(statement, []);
  await run('INSERT INTO heartbeat (name, at) VALUES ($1, now()) ON CONFLICT (name) DO NOTHING', [mark]);
}

export async function query(text, params = []) {
  if (!run) {
    const sql = neon(process.env.DATABASE_URL);
    run = (t, p) => sql.query(t, p);
  }
  ready ??= prepare().catch((error) => { ready = undefined; throw error; });
  await ready;
  return run(text, params);
}
