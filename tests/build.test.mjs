import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'zukicalc-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const inputs = {
    'index.html': '<!doctype html><title>ZukiCalc</title><link rel="stylesheet" href="./src/styles.css"><script type="module" src="./src/app.js"></script>',
    'src/app.js': 'export const app = "ZukiCalc";',
    'src/budget.js': 'export const amount = 1;',
    'src/styles.css': 'body{color:#123}',
    'private-backup.json': '{"private":true}',
    'tests/not-public.js': 'throw Error("do not ship tests")',
    'src/not-public.txt': 'not an app asset',
    'public/icons/icon-192.png': 'test-image-192',
    'public/icons/icon-512.png': 'test-image-512',
    'public/icons/maskable-512.png': 'test-image-maskable',
    'public/manifest.webmanifest': await readFile(path.join(project, 'public/manifest.webmanifest')),
    'public/sw.js': await readFile(path.join(project, 'public/sw.js')),
  };
  for (const [name, content] of Object.entries(inputs)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), content);
  }
  return root;
}

test('build ships only app files and uses content-based versions', async t => {
  const root = await fixture(t);
  const first = await build({ root });
  const second = await build({ root });
  assert.equal(first.version, second.version);
  assert(!first.files.includes('private-backup.json'));
  assert(!first.files.includes('tests/not-public.js'));
  assert(!first.files.includes('src/not-public.txt'));
  assert((await readdir(first.output)).includes('.nojekyll'));
  const worker = await readFile(path.join(first.output, 'sw.js'), 'utf8');
  assert(!worker.includes('__BUILD_VERSION__'));
  assert(!worker.includes('__PRECACHE_MANIFEST__'));
  assert(first.precache.every(url => !url.startsWith('/')));
  await writeFile(path.join(root, 'public/icons/icon-512.png'), 'updated-logo');
  const updated = await build({ root });
  assert.notEqual(updated.version, first.version);
});

test('missing icons and root-absolute asset URLs fail the build clearly', async t => {
  const root = await fixture(t);
  await rm(path.join(root, 'public/icons/icon-192.png'));
  await assert.rejects(build({ root }), /Missing required app file: public\/icons\/icon-192.png/);
  await writeFile(path.join(root, 'public/icons/icon-192.png'), 'image');
  await writeFile(path.join(root, 'index.html'), '<script src="/src/app.js"></script>');
  await assert.rejects(build({ root }), /relative asset URL/);
});

test('worker serves its app shell offline at a GitHub project path without caching private requests', async t => {
  const root = await fixture(t);
  const result = await build({ root });
  const worker = await readFile(path.join(result.output, 'sw.js'), 'utf8');
  const listeners = new Map();
  const scope = 'https://example.github.io/ZukiCalc/';
  const cached = new Map([[`${scope}index.html`, new Response('<h1>Cached ZukiCalc</h1>')]]);
  const deleted = [];
  let skipped = false;
  vm.runInNewContext(worker, {
    URL, Request, Response, Set, Promise,
    self: {
      registration: { scope },
      clients: { claim: async () => {} },
      addEventListener: (name, fn) => listeners.set(name, fn),
      skipWaiting: () => { skipped = true; },
    },
    caches: {
      open: async () => ({ match: async key => cached.get(key), put: async () => { throw new Error('Unexpected write'); } }),
      keys: async () => ['another-app-cache', 'zukicalc-%2FZukiCalc%2F-old', `zukicalc-%2FZukiCalc%2F-${result.version}`],
      delete: async name => deleted.push(name),
    },
    fetch: async () => { throw new Error('Offline'); },
  });
  let response;
  listeners.get('fetch')({ request: { method: 'GET', url: scope, mode: 'navigate' }, respondWith: promise => { response = promise; } });
  assert.equal(await (await response).text(), '<h1>Cached ZukiCalc</h1>');
  for (const url of [`${scope}private-backup.json`, 'https://example.github.io/OtherApp/file.js', 'https://foreign.test/api']) {
    listeners.get('fetch')({ request: { method: 'GET', url, mode: 'cors' }, respondWith: () => { throw new Error(`Intercepted non-app request: ${url}`); } });
  }
  let activation;
  listeners.get('activate')({ waitUntil: promise => { activation = promise; } });
  await activation;
  assert.deepEqual(deleted, ['zukicalc-%2FZukiCalc%2F-old']);
  assert.equal(skipped, false);
  listeners.get('message')({ data: { type: 'SKIP_WAITING' } });
  assert.equal(skipped, true);
});
