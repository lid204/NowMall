
import 'dotenv/config';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const BASE_URL = 'http://127.0.0.1:3001';
const MODE = process.argv[2];
const EMAIL = process.env.E2E_EMAIL || 'seller_e2e@nowmall.local';
const PASSWORD = process.env.E2E_PASSWORD || 'ChangeMe123!';

if (MODE !== 'live' && MODE !== 'bad') {
  console.error('Usage: node scripts/e2e-publish-debug.mjs live');
  process.exit(2);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body;

  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  return { status: response.status, body };
}

function safeLog(text, key) {
  const safe = String(text || '')
    .replaceAll(key, '[REDACTED]')
    .replace(/rtmp:\/\/[^\s'"]+/gi, 'rtmp://[REDACTED]')
    .replace(/key=[^&\s'"]+/gi, 'key=[REDACTED]');

  const lines = safe.split(/\r?\n/);

  console.log('DIAGNOSTIC_LINES=' + lines.length);
  lines.slice(-15).forEach(function (line) {
    console.log(line);
  });
}

async function main() {
  const login = await requestJson(BASE_URL + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });

  const token = login.body && login.body.accessToken;
  const userId = login.body && login.body.user && login.body.user.id;

  if (login.status !== 200 || !token || !userId) {
    console.error('LOGIN_FAIL HTTP_STATUS=' + login.status);
    process.exitCode = 1;
    return;
  }

  const list = await requestJson(BASE_URL + '/livestreams', {
    headers: { authorization: 'Bearer ' + token },
  });

  if (list.status !== 200 || !Array.isArray(list.body)) {
    console.error('LIVESTREAM_LIST_FAIL HTTP_STATUS=' + list.status);
    process.exitCode = 1;
    return;
  }

  const live = list.body.find(function (item) {
    return item.createdById === userId && item.status === 'LIVE';
  });

  if (!live) {
    console.error('NO_LIVE');
    process.exitCode = 1;
    return;
  }

  const ingest = await requestJson(
    BASE_URL + '/streaming/ingest/' + encodeURIComponent(live.id),
    { headers: { authorization: 'Bearer ' + token } },
  );

  const key = ingest.body && ingest.body.streamKey;

  if (ingest.status !== 200 || typeof key !== 'string' || !key) {
    console.error('INGEST_FAIL HTTP_STATUS=' + ingest.status);
    process.exitCode = 1;
    return;
  }

  const badKey = key.slice(0, -1) + (key.endsWith('A') ? 'B' : 'A');
  const publishKey = MODE === 'live' ? key : badKey;
  const containerName = 'nm-e2e-debug-' + Date.now().toString(36);

  const publishUrl =
    'rtmp://streaming:1935/live/' + live.id + '?key=' + publishKey;

  const ffmpegCommand = [
    'ffmpeg', '-hide_banner', '-loglevel', 'info',
    '-re', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25',
    '-f', 'lavfi', '-i', 'sine=frequency=440',
    '-t', '25', '-c:v', 'libx264', '-preset', 'veryfast',
    '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-g', '25',
    '-c:a', 'aac', '-f', 'flv', "'" + publishUrl + "'",
  ].join(' ');

  const dockerArgs = [
    'run', '--rm', '--name', containerName,
    '--network', 'luanvantotnghiep_default',
    'alfg/nginx-rtmp', 'sh', '-c', ffmpegCommand,
  ];

  console.log('MODE=' + MODE);
  console.log('LOGIN=OK');
  console.log('LIVE_FOUND=true');
  console.log('INGEST_KEY_RECEIVED=true');

  let output = '';
  let exitCode = 0;

  try {
    const result = await run('docker', dockerArgs, {
      timeout: 60000,
      maxBuffer: 5 * 1024 * 1024,
    });
    output = (result.stdout || '') + '\n' + (result.stderr || '');
  } catch (error) {
    output = (error.stdout || '') + '\n' + (error.stderr || '');
    exitCode = error.code || 'ERROR';
  }

  console.log('FFMPEG_EXIT=' + exitCode);
  safeLog(output, key);

  try {
    const result = await run('docker', [
      'exec', 'nowmall-streaming', 'sh', '-c',
      'find /var/lib/nginx/hls -type f',
    ], { timeout: 10000 });

    const files = result.stdout.split(/\r?\n/).filter(function (file) {
      return file.trim() && !file.endsWith('/.gitkeep');
    });

    console.log('HLS_MEDIA_FILES=' + files.length);
    files.slice(0, 10).forEach(function (file) {
      console.log('HLS_FILE=' + file);
    });
  } catch {
    console.log('HLS_CHECK=FAILED');
  }

  console.log('DEBUG_RUN_FINISHED');
}

main().catch(function () {
  console.error('DEBUG_SCRIPT_FAILED');
  process.exitCode = 1;
});
