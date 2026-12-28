import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// Generate one private key per build so separate serverless workers can open
// the same short-lived session. This file never contains user information.
writeFileSync('.chatgpt-session-key', randomBytes(32).toString('hex'), {
  mode: 0o600,
});
