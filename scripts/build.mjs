import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const requiredFiles = [
  'index.html',
  'src/app.js',
  'src/budget.js',
  'src/styles.css',
  'public/sw.js',
  'public/manifest.webmanifest',
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
  'public/icons/maskable-512.png',
];

async function walk(root, relative = '') {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue;
    const file = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await walk(root, file));
    else if (entry.isFile()) files.push(file);
    else throw new Error(`Unsupported build input: ${file}. Use regular files, not symlinks.`);
  }
  return files;
}

/** Build only explicit app inputs. Personal backups, tests and repository metadata stay out. */
export async function build({ root = projectRoot, output = path.join(root, 'dist') } = {}) {
  for (const file of requiredFiles) {
    try { await readFile(path.join(root, file)); }
    catch { throw new Error(`Missing required app file: ${file}`); }
  }
  const files = new Map();
  files.set('index.html', await readFile(path.join(root, 'index.html')));
  for (const file of await walk(path.join(root, 'src'))) {
    if (!/\.(?:js|css)$/.test(file)) continue;
    files.set(`src/${file}`, await readFile(path.join(root, 'src', file)));
  }
  for (const file of await walk(path.join(root, 'public'))) {
    files.set(file, await readFile(path.join(root, 'public', file)));
  }

  const manifest = JSON.parse(files.get('manifest.webmanifest').toString('utf8'));
  for (const field of ['id', 'scope', 'start_url']) {
    if (manifest[field] !== './') throw new Error(`manifest.${field} must be './' for portable deployment.`);
  }
  for (const icon of manifest.icons ?? []) {
    if (!files.has(icon.src.replace(/^\.\//, ''))) throw new Error(`Missing manifest icon: ${icon.src}`);
  }
  const html = files.get('index.html').toString('utf8');
  for (const match of html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
    const reference = match[1];
    if (/^(?:#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) continue;
    if (reference.startsWith('/')) throw new Error(`Use a relative asset URL for GitHub Pages: ${reference}`);
    const filename = reference.split(/[?#]/)[0].replace(/^\.\//, '');
    if (filename && filename !== '.' && !files.has(filename)) throw new Error(`Missing HTML asset: ${reference}`);
  }
  const digest = createHash('sha256');
  for (const [name, content] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    digest.update(name).update('\0').update(content).update('\0');
  }
  const version = digest.digest('hex').slice(0, 20);
  const precache = ['./', ...[...files.keys()].filter(name => name !== 'sw.js').sort()];
  const source = files.get('sw.js').toString('utf8');
  if (!source.includes('__BUILD_VERSION__') || !source.includes("'__PRECACHE_MANIFEST__'")) {
    throw new Error('Service-worker template is missing its build placeholders.');
  }
  files.set('sw.js', Buffer.from(source
    .replaceAll('__BUILD_VERSION__', version)
    .replace("'__PRECACHE_MANIFEST__'", JSON.stringify(precache))));
  files.set('.nojekyll', Buffer.from(''));

  const resolvedOutput = path.resolve(output);
  if (resolvedOutput === path.resolve(root) || !resolvedOutput.startsWith(`${path.resolve(root)}${path.sep}`)) {
    throw new Error('Build output must be a subdirectory inside the project.');
  }
  await rm(resolvedOutput, { force: true, recursive: true });
  for (const [name, content] of files) {
    const target = path.join(resolvedOutput, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return { output: resolvedOutput, version, files: [...files.keys()], precache };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await build();
    console.log(`Built ZukiCalc ${result.version}: ${result.files.length} files in ${result.output}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
