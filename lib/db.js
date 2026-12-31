// Saved accounts and work, in Postgres (Neon).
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
  'CREATE TABLE IF NOT EXISTS session_names (course text NOT NULL, item text NOT NULL, name text NOT NULL, PRIMARY KEY (course, item))',
  `CREATE TABLE IF NOT EXISTS extensions (course text NOT NULL, assignment text NOT NULL, asked timestamptz NOT NULL, was timestamptz NOT NULL,
    moved timestamptz, reason text NOT NULL, status text NOT NULL, PRIMARY KEY (course, assignment))`,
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

export async function query(text, params = []) {
  if (!run) {
    const sql = neon(process.env.DATABASE_URL);
    run = (t, p) => sql.query(t, p);
  }
  ready ??= (async () => { for (const statement of SCHEMA) await run(statement, []); })().catch((error) => { ready = undefined; throw error; });
  await ready;
  return run(text, params);
}
