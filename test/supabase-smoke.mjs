// Exercises the Supabase REST persistence adapter against a local PostgREST-shaped test double.
// This validates request/serialization/restart behavior, not a live Supabase project.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

let state = null;
const observedHeaders = [];
const mock = http.createServer(async (req, res) => {
  observedHeaders.push({ apikey: req.headers.apikey || '', authorization: req.headers.authorization || '' });
  if (req.url.startsWith('/rest/v1/loki_app_state') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(state ? [{ payload: state.payload }] : []));
    return;
  }
  if (req.url.startsWith('/rest/v1/loki_app_state') && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    state = JSON.parse(raw);
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(404); res.end();
});
mock.listen(0, '127.0.0.1');
await once(mock, 'listening');
const mockPort = mock.address().port;
const appPort = mockPort + 1;
const base = `http://127.0.0.1:${appPort}`;
const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: String(appPort),
  SUPABASE_URL: `http://127.0.0.1:${mockPort}`,
  SUPABASE_SECRET_KEY: 'sb_secret_test-key',
  SESSION_SECRET: 'test-session-secret-that-is-long-enough-for-this-smoke-test',
  CREATOR_USERNAME: 'owner',
  CREATOR_PASSWORD: 'OwnerPass123',
};
let child;
async function start() {
  child = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  let output = '';
  const started = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server startup timed out: ' + output)), 10000);
    child.stdout.on('data', (chunk) => {
      output += String(chunk);
      if (output.includes('http://localhost')) { clearTimeout(timeout); resolve(); }
    });
    child.once('exit', (code) => { clearTimeout(timeout); reject(new Error(`Server exited ${code}: ${output}`)); });
  });
  await started;
}
async function stop() {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([once(child, 'exit'), wait(3000)]);
  child = null;
}
async function request(path, options = {}) {
  return fetch(base + path, options);
}
try {
  await start();
  const signup = await request('/api/auth/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'persist_user', password: 'Persist123', name: 'Persist Student', regNo: '24TH0123', dept: 'IT', year: 2 }),
  });
  if (!signup.ok) throw new Error('Signup failed: ' + await signup.text());
  const cookie = signup.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw new Error('Signup did not return a session cookie');
  await wait(500);
  if (!state?.payload?.users?.some((u) => u.username === 'persist_user')) throw new Error('User was not persisted to Supabase mock');
  if (!observedHeaders.length || observedHeaders.some((h) => h.apikey !== 'sb_secret_test-key' || h.authorization)) throw new Error('New Supabase secret key must be sent only in the apikey header.');
  await stop();
  await start();
  const me = await request('/api/me', { headers: { Cookie: cookie } });
  const meJson = await me.json();
  if (!me.ok || meJson.role !== 'user' || meJson.user?.username !== 'persist_user') throw new Error('User/session was not restored after server restart: ' + JSON.stringify(meJson));
  console.log('Supabase adapter smoke test passed: write, restart, reload, authenticated read and sb_secret_* apikey header handling.');
} finally {
  await stop();
  mock.close();
}
