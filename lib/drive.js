// The two Drive calls the app needs, with either a service account or an API key.
import { createSign } from 'node:crypto';

const API = 'https://www.googleapis.com/drive/v3/files';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export class DriveError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

let cachedToken = { value: '', expires: 0 };

async function accessToken(rawKey) {
  if (cachedToken.expires > Date.now()) return cachedToken.value;
  const { client_email: email, private_key: privateKey } = JSON.parse(rawKey);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: email,
    scope: 'https://www.googleapis.com/auth/drive.metadata.readonly',
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(privateKey, 'base64url');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) throw new DriveError('config', 'Google rejected the service account key.');
  const body = await res.json();
  cachedToken = { value: body.access_token, expires: Date.now() + (body.expires_in - 120) * 1000 };
  return cachedToken.value;
}

export function driveClient(env = process.env) {
  const { GOOGLE_SERVICE_ACCOUNT: account, GOOGLE_API_KEY: apiKey } = env;
  if (!account && !apiKey) throw new DriveError('config', 'No Google credentials are set.');

  async function call(url) {
    url.searchParams.set('supportsAllDrives', 'true');
    const headers = account
      ? { authorization: `Bearer ${await accessToken(account)}` }
      : { 'x-goog-api-key': apiKey };
    const res = await fetch(url, { headers });
    if (res.ok) return res.json();
    const detail = (await res.json().catch(() => null))?.error?.message ?? res.statusText;
    if (res.status === 404) throw new DriveError('not_shared', detail);
    throw new DriveError(res.status === 429 ? 'busy' : 'config', detail);
  }

  return {
    async getFolder(id) {
      const url = new URL(`${API}/${id}`);
      url.searchParams.set('fields', 'id,name,mimeType');
      const item = await call(url);
      if (item.mimeType !== 'application/vnd.google-apps.folder') {
        throw new DriveError('not_folder', 'That link is a file.');
      }
      return item;
    },

    async listChildren(id) {
      const items = [];
      let pageToken = '';
      do {
        const url = new URL(API);
        url.searchParams.set('q', `'${id}' in parents and trashed = false`);
        url.searchParams.set('fields', 'nextPageToken,files(id,name,description,mimeType,shortcutDetails(targetId,targetMimeType))');
        url.searchParams.set('pageSize', '1000');
        url.searchParams.set('includeItemsFromAllDrives', 'true');
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const page = await call(url);
        items.push(...page.files);
        pageToken = page.nextPageToken ?? '';
      } while (pageToken);
      return items;
    },
  };
}
