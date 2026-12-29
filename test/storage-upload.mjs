import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile('public/js/storage-upload.js', 'utf8');
const store = await readFile('public/js/store.js', 'utf8');

const checks = [
  ['Account-holder limit is 30 MB', /ACCOUNT_MAX_BYTES\s*=\s*30\s*\*\s*1024\s*\*\s*1024/],
  ['TUS Upload import', /import\s*\{\s*Upload\s*\}\s*from/],
  ['50 MB limit', /50\s*\*\s*1024\s*\*\s*1024/],
  ['JPEG support', /image\/jpeg/],
  ['PNG support', /image\/png/],
  ['WebP support', /image\/webp/],
  ['Secure ticket request', /\/api\/storage\/profile-upload/],
  ['Signed upload token', /['\"]x-signature['\"]:\s*config\.token/],
  ['Resumable chunk upload', /chunkSize:/],
  ['Upload completion verification', /profile-upload\/complete/],
  ['Upload progress callback', /onProgress\(bytesUploaded,\s*bytesTotal\)/],
  ['Private photo URL is fetched even when public user data omits the Storage path', /state\.me\?\.role === 'user' && state\.me\.user[\s\S]*?api\('\/me\/photo'\)/]
];

for (const [name, pattern] of checks) {
  assert.match(source + '\n' + store, pattern, `Missing: ${name}`);
  console.log(`✓ ${name}`);
}

console.log(`\n${checks.length} uploader checks passed.`);
