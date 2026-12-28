import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

// Only installation configuration belongs here. Never write user credentials.
const filename = '.env.local';
const existing = existsSync(filename) ? readFileSync(filename, 'utf8') : '';
const defaults = {
  CHATGPT_ORIGIN: 'http://127.0.0.1:3000',
  CHATGPT_HOST_ID: 'urn:uuid:' + randomUUID(),
  CHATGPT_SESSION_SECRET: randomBytes(32).toString('hex'),
};
const missing = Object.entries(defaults).filter(
  ([name]) => !new RegExp('^\\s*' + name + '\\s*=', 'm').test(existing)
);
if (missing.length) {
  appendFileSync(
    filename,
    '\n' + missing.map(([name, value]) => name + '=' + value).join('\n') + '\n',
    { mode: 0o600 }
  );
}
console.log(
  'Checked .env.local. Existing values were preserved. Open the exact CHATGPT_ORIGIN in your browser.'
);
