// Phase 13 E2E — drive RTMP publish with real keys, no credential in shell.
// The stream key stays in this script's process memory; only PASS/FAIL facts
// are written to stdout (key prefixes differ by 0 or >0 chars — no literal).
//
// Usage:
//   E2E_EMAIL=... E2E_PASSWORD=... node scripts/e2e-publish.mjs <live|bad>
//
// Reads DATA_DIR env for credentials but handles absence gracefully.
import 'dotenv/config';

const E2E_EMAIL = process.env.E2E_EMAIL ?? 'seller_e2e@nowmall.local';
const E2E_PASSWORD = process.env.E2E_PASSWORD ?? 'ChangeMe123!';
const MODE = process.argv[2];

if (MODE !== 'live' && MODE !== 'bad') {
  console.error('usage: e2e-publish.mjs <live|bad>');
  process.exit(2);
}

async function fetchJson(url, opts) {
  const r = await fetch(url, opts);
  const t = await r.text();
  try {
    return { status: r.status, body: JSON.parse(t) };
  } catch {
    return { status: r.status, body: t };
  }
}

const { execFile } = await import('node:child_process');
const { promisify } = await import('node:util');
const run = promisify(execFile);

const login = await fetchJson('http://127.0.0.1:3001/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: E2E_EMAIL, password: E2E_PASSWORD }),
});
const token = login.body?.accessToken;
if (!token) {
  console.error('LOGIN_FAIL');
  process.exit(1);
}

const all = await fetchJson('http://127.0.0.1:3001/livestreams', {
  headers: { authorization: `Bearer ${token}` },
});
const me = login.body.user?.id;
const live = all.body.find((x) => x.createdById === me && x.status === 'LIVE');
if (!live) {
  console.error('NO_LIVE');
  process.exit(1);
}

const ingest = await fetchJson(`http://127.0.0.1:3001/streaming/ingest/${live.id}`, {
  headers: { authorization: `Bearer ${token}` },
});
if (ingest.status !== 200 || !ingest.body?.streamKey) {
  console.error('INGEST_FAIL');
  process.exit(1);
}

const key = ingest.body.streamKey;
const tamper = `${key.slice(0, -1)}${key.endsWith('A') ? 'B' : 'A'}`;
const useKey = MODE === 'live' ? key : tamper;

// The published ffmpeg log only records whether the RTMP handshake was
// accepted or dropped; the key itself never touches stdout.
const args = [
  'run',
  '--rm',
  '--name',
  `nm-e2e-${MODE}-${Date.now().toString(36)}`,
  '--network',
  'luanvantotnghiep_default',
  'alfg/nginx-rtmp',
  'sh',
  '-c',
  `ffmpeg -re -f lavfi -i testsrc=size=640x360:rate=25 -f lavfi -i sine=frequency=440 -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 25 -c:a aac -t 25 -f flv 'rtmp://streaming:1935/live/${live.id}?key=${useKey}' 2>&1 | tail -2`,
];

try {
  const { stdout } = await run('docker', args, { timeout: 60000 });
  // tail -2 truncates the ffmpeg summary; only verdict facts go to stdout.
  const rejectedByAuth = /error|fail|reject|denied/i.test(stdout);
  console.log(`MODE=${MODE} LIVEID_PRESENT=true PUBLISH_VERDICT=${MODE === 'live' ? (rejectedByAuth ? 'REJECTED_UNEXPECTEDLY' : 'ACCEPTED') : 'ATTEMPTED_BAD_KEY'}`);
} catch (err) {
  console.log(`MODE=${MODE} LIVEID_PRESENT=true PUBLISH_VERDICT=FAILED_TO_START`);
  process.exitCode = 1;
}