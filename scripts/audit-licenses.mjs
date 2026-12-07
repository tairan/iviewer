#!/usr/bin/env node
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fontNotices } from './font-notices.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const allowed = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', 'CC0-1.0', '0BSD', 'BlueOak-1.0.0', 'Unlicense']);

// Parse the entire expression, including unselected alternatives. AND binds tighter than OR.
export function permits(license) {
  if (Array.isArray(license)) return license.some(permits);
  if (license && typeof license === 'object') return permits(license.type);
  if (typeof license !== 'string') return false;
  const tokens = license.match(/[()]|[^()\s]+/g) ?? [];
  let cursor = 0;
  function atom() {
    const token = tokens[cursor++];
    if (token === '(') {
      const result = alternatives();
      if (tokens[cursor++] !== ')') throw Error('unclosed group');
      return result;
    }
    if (!token || !/^[\w.+-]+$/.test(token) || ['AND', 'OR', 'WITH'].includes(token)) throw Error('expected license');
    if (tokens[cursor] === 'WITH') {
      cursor++;
      const exception = tokens[cursor++];
      if (!exception || !/^[\w.-]+$/.test(exception) || ['AND', 'OR', 'WITH'].includes(exception)) throw Error('expected exception');
      return false;
    }
    return allowed.has(token);
  }
  function conjunction() {
    let result = atom();
    while (tokens[cursor] === 'AND') { cursor++; result = atom() && result; }
    return result;
  }
  function alternatives() {
    let result = conjunction();
    while (tokens[cursor] === 'OR') { cursor++; result = conjunction() || result; }
    return result;
  }
  try { return alternatives() && cursor === tokens.length; } catch { return false; }
}

const engine = fileURLToPath(new URL('../web-engine/', import.meta.url));
const root = path.dirname(path.resolve(engine));
const text = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
function packageNotice(dir, pkg) {
  const files = fs.readdirSync(dir).filter(f => /^(licen[sc]e|copying|notice)(?:$|[.\-])/i.test(f) && fs.statSync(path.join(dir, f)).isFile()).sort();
  let terms = files.filter(f => !(pkg.name === 'dompurify' && f === 'LICENSE-MPL')).map(f => text(path.join(dir, f))).join('\n\n');
  if (pkg.name === 'dompurify') terms = text(path.join(dir, 'dist/purify.es.mjs')).split('\n')[0] + '\n\n' + terms;
  if (pkg.name === 'jszip') terms = terms.split(/\nGPL version 3\n/i)[0].trim();
  if (pkg.name === 'pako') terms += '\n\n' + text(path.join(dir, 'lib/zlib/deflate.js')).match(/\/\/ \(C\)[\s\S]*?from any source distribution\./)[0].replace(/^\/\/ ?/gm, '');
  // Shiki embeds vscode-oniguruma's WASM, which includes the Oniguruma C library.
  if (pkg.name === '@shikijs/engine-oniguruma') {
    if (pkg.devDependencies?.['vscode-oniguruma'] !== '1.7.0') throw Error('Refresh the embedded Oniguruma licenses');
    terms += '\n\nvscode-oniguruma 1.7.0\n' + ['vscode-oniguruma.txt', 'oniguruma-notices.txt'].map(f => text(path.join(root, 'scripts/licenses', f))).join('\n\n');
  }
  if (!terms && pkg.name === '@nodable/entities') terms = text(path.join(root, 'scripts/licenses/nodable-entities.txt'));
  if (!terms && ['isarray', 'strictdom', 'fastdom'].includes(pkg.name)) terms = text(path.join(dir, 'README.md')).split(/\n## License\s*\n/i)[1]?.trim();
  // These two distributions declare MIT and publish no separate copyright notice.
  if (!terms && pkg.license === 'MIT' && ['@antv/event-emitter', 'measury'].includes(pkg.name)) terms = `${pkg.repository.url}\n\n` + text(path.join(root, 'LICENSE')).match(/Permission is hereby[\s\S]+/)[0];
  if (!terms) throw Error(`Missing license text for ${pkg.name}@${pkg.version}`);
  const selection = { dompurify: 'Apache-2.0', jszip: 'MIT' }[pkg.name] ?? pkg.license;
  return `${pkg.name}@${pkg.version} — ${selection}\n\n${terms}`;
}
function generateNotices(manifest) {
  const sections = new Map();
  function visit(parent, name, optional = false) {
    const search = createRequire(path.join(parent, 'package.json')).resolve.paths('npm-package');
    const location = search.map(p => path.join(p, name)).find(p => fs.existsSync(path.join(p, 'package.json')));
    if (!location && optional) return;
    if (!location) throw Error(`Missing dependency ${name} of ${parent}`);
    const dir = fs.realpathSync(location), pkg = JSON.parse(text(path.join(dir, 'package.json')));
    const key = `${pkg.name}@${pkg.version}`;
    if (sections.has(key)) return;
    sections.set(key, packageNotice(dir, pkg));
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies })) {
      visit(dir, dep, dep in (pkg.optionalDependencies ?? {}) || pkg.peerDependenciesMeta?.[dep]?.optional);
    }
  }
  for (const name of [...Object.keys(manifest.dependencies), 'jszip']) visit(engine, name);
  const fonts = fontNotices(engine);
  const license = fs.readFileSync(path.join(root, 'LICENSE'));
  const notices = [license.toString().trim(), text(path.join(root, 'NOTICE')), ...[...sections.keys()].sort().map(key => sections.get(key)), 'KaTeX font assets — OFL-1.1\n\n' + fonts, text(path.join(root, 'scripts/licenses/OFL-1.1.txt'))].join('\n\n' + '='.repeat(72) + '\n\n') + '\n';
  function output(file, bytes) {
    if (process.argv.includes('--write')) fs.writeFileSync(file, bytes);
    else if (!fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(bytes))) throw Error(`Missing or stale ${file}. Regenerate with --write`);
  }
  output(path.join(root, 'THIRD_PARTY_NOTICES.txt'), notices);
  for (const target of ['iViewer', 'iViewerQuickLook']) {
    const dir = path.join(root, 'macOS', target, 'Resources');
    output(path.join(dir, 'LICENSE'), license);
    output(path.join(dir, 'THIRD_PARTY_NOTICES.txt'), notices);
  }
  console.log(`Verified notices for ${sections.size} package versions.`);
}
function audit() {
  const modules = path.join(engine, 'node_modules');
  const checked = new Set();
  const visited = new Set();
  const violations = [];
  const entries = dir => fs.readdirSync(dir, { withFileTypes: true });
  function inspect(dir) {
    const real = fs.realpathSync(dir);
    if (checked.has(real)) return;
    checked.add(real);
    const pkg = JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8'));
    const license = pkg.license ?? pkg.licenses;
    if (!permits(license) || pkg.name === '@viz-js/viz') {
      violations.push(`${pkg.name}@${pkg.version}: ${JSON.stringify(license) ?? 'missing license'}${pkg.name === '@viz-js/viz' ? ' (embedded EPL Graphviz)' : ''}`);
    }
    const nested = path.join(real, 'node_modules');
    if (fs.existsSync(nested)) scan(nested);
  }
  function scan(dir) {
    const real = fs.realpathSync(dir);
    if (visited.has(real)) return;
    visited.add(real);
    for (const entry of entries(real)) {
      const target = path.join(real, entry.name);
      if (entry.name === '.pnpm') {
        for (const slot of entries(target)) {
          const nested = path.join(target, slot.name, 'node_modules');
          if (fs.existsSync(nested)) scan(nested);
        }
      } else if (entry.name.startsWith('@')) {
        for (const child of entries(target)) inspect(path.join(target, child.name));
      } else if (!entry.name.startsWith('.') && (entry.isDirectory() || entry.isSymbolicLink())) {
        inspect(target);
      }
    }
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(engine, 'package.json'), 'utf8'));
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
    if (!fs.existsSync(path.join(modules, name, 'package.json'))) violations.push(`${name}: missing installation`);
  }
  scan(modules);
  const core = fileURLToPath(new URL('../macOS/iViewerCore', import.meta.url));
  const swift = JSON.parse(execFileSync('swift', ['package', '--package-path', core, 'dump-package'], { encoding: 'utf8' }));
  if (swift.dependencies.length) violations.push('iViewerCore must use only system frameworks');
  try { generateNotices(manifest); } catch (error) { violations.push(error.message); }
  for (const message of violations) console.error(message);
  console.log(`Audited ${checked.size} installed packages. ${violations.length} violations.`);
  process.exitCode = violations.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) audit();
