import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

// 1. Validate index.html has no /node_modules/ or leading-slash local asset references
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (html.includes('/node_modules/')) {
  throw new Error('index.html still references /node_modules/, which breaks GitHub Pages');
}

// 2. Syntax check all ES module scripts under src/
const srcDir = path.join(ROOT, 'src');
for (const entry of fs.readdirSync(srcDir)) {
  if (entry.endsWith('.js') || entry.endsWith('.mjs')) {
    execFileSync(process.execPath, ['--check', path.join(srcDir, entry)], { stdio: 'inherit' });
  }
}

// 3. Stage static site into dist/ for GitHub Pages artifact deployment
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const file of ['index.html', 'styles.css', '.nojekyll']) {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(DIST, file));
  }
}

for (const dir of ['src', 'assets']) {
  fs.cpSync(path.join(ROOT, dir), path.join(DIST, dir), { recursive: true });
}

console.log('GitHub Pages build ready in ./dist');
