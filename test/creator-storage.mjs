import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const server = await readFile('server.js', 'utf8');
const uploader = await readFile('public/js/storage-upload.js', 'utf8');
const studio = await readFile('public/js/views/studio.js', 'utf8');

const account = await readFile('public/js/views/account.js', 'utf8');
const appsScript = await readFile('apps-script/Code.gs', 'utf8');

const checks = [
  ['Account server limit is 30 MB', /ACCOUNT_PHOTO_MAX_BYTES\s*=\s*30\s*\*\s*1024\s*\*\s*1024/],
  ['Creator server limit is 50 MB', /CREATOR_PHOTO_MAX_BYTES\s*=\s*50\s*\*\s*1024\s*\*\s*1024/],
  ['Account browser limit is 30 MB', /ACCOUNT_MAX_BYTES\s*=\s*30\s*\*\s*1024\s*\*\s*1024/],
  ['Creator browser limit is 50 MB', /CREATOR_MAX_BYTES\s*=\s*50\s*\*\s*1024\s*\*\s*1024/],
  ['Account upload endpoint remains present', /profile-upload/],
  ['Account completion verification remains present', /profile-upload\/complete/],
  ['Creator uploader is exported', /export async function uploadCreatorPhoto/],
  ['Creator upload requests a separate ticket', /api\/storage\/creator-upload/],
  ['Creator upload uses a signed token', /['\"]x-signature['\"]:\s*config\.token/],
  ['Creator upload uses resumable TUS', /new Upload\(file/],
  ['Creator upload verifies completion', /creator-upload\/complete/],
  ['Creator upload ticket endpoint is creator-authenticated', /route\('POST', \'\/api\/storage\/creator-upload\', \'creator\'/],
  ['Creator upload completion verifies stored object metadata', /creator-photo-upload[\s\S]*object\/info/],
  ['Creator photo removal endpoint is protected', /route\('DELETE', \'\/api\/storage\/creator-photo\', \'creator\'/],
  ['Account editor uses TUS uploader', /uploadProfilePhoto\(f/],
  ['Creator editor uses TUS uploader', /uploadCreatorPhoto\(f/],
  ['CSP permits Supabase Storage requests and signed images', /img-src[^;]*https:\/\/\*\.supabase\.co[\s\S]*connect-src[^;]*https:\/\/\*\.supabase\.co/],
  ['Apps Script has no Google Drive photo implementation', /DriveApp|function photo_|case \'photo\'/],
  ['Apps Script no longer depends on the legacy KEEP marker', /\bKEEP\b/],
  ['Creator profile save route remains present', /creator\/profile/],
];

for (const [name, pattern] of checks) {
  const combined = uploader + '\n' + server + '\n' + studio + '\n' + account + '\n' + appsScript;
  if (name === 'Apps Script has no Google Drive photo implementation' || name === 'Apps Script no longer depends on the legacy KEEP marker') assert.doesNotMatch(combined, pattern, `Unexpected: ${name}`);
  else assert.match(combined, pattern, `Missing: ${name}`);
  console.log(`✓ ${name}`);
}

console.log(`\n${checks.length} creator storage checks passed.`);
