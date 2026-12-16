import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const srcRoot = path.join(webRoot, 'src');

function collectFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

test('web/src contains only TypeScript/CSS sources and zero legacy JS/JSX', () => {
  const files = collectFiles(srcRoot);
  assert.ok(files.length > 0, 'Expected web/src files to exist');
  const legacyJs = files.filter((file) => /\.(js|jsx|mjs|cjs)$/i.test(file));
  assert.deepEqual(legacyJs, []);
});

test('web/src enforces strict TypeScript (no explicit any annotations)', () => {
  const tsFiles = collectFiles(srcRoot).filter((file) => /\.(ts|tsx)$/i.test(file));
  const violations = [];
  for (const file of tsFiles) {
    const text = fs.readFileSync(file, 'utf8');
    if (/:\s*any\b|\bas\s+any\b|<any>/.test(text)) {
      violations.push(path.relative(webRoot, file));
    }
  }
  assert.deepEqual(violations, []);
});

test('INDIAN_STATES exports canonical unique state and UT list for holiday/site pickers', async () => {
  const mod = await import('../src/utils/indianStates.ts');
  assert.ok(Array.isArray(mod.INDIAN_STATES));
  assert.equal(new Set(mod.INDIAN_STATES).size, mod.INDIAN_STATES.length);
  assert.ok(mod.INDIAN_STATES.includes('Delhi'));
  assert.ok(mod.INDIAN_STATES.includes('Madhya Pradesh'));
  assert.ok(mod.INDIAN_STATES.includes('Maharashtra'));
});

test('Phase 5 guardrails: no image uploads, webcam, or login decorations inside authenticated app', () => {
  const forbiddenEmployee = /FileReader|accept="image|receipt_photo|react-webcam|ShootingStars|bg-arch-grid/;
  const employeeDir = path.join(srcRoot, 'pages', 'employee');
  for (const file of collectFiles(employeeDir)) {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(forbiddenEmployee.test(text), false, `Forbidden pattern in ${path.relative(webRoot, file)}`);
  }

  const forbiddenAppShell = /ShootingStars|bg-arch-grid/;
  const protectedDirs = [
    path.join(srcRoot, 'features'),
    path.join(srcRoot, 'pages', 'admin'),
  ];
  for (const dir of protectedDirs) {
    for (const file of collectFiles(dir)) {
      const text = fs.readFileSync(file, 'utf8');
      assert.equal(forbiddenAppShell.test(text), false, `Forbidden decoration in ${path.relative(webRoot, file)}`);
    }
  }
  const layoutText = fs.readFileSync(path.join(srcRoot, 'components', 'Layout.tsx'), 'utf8');
  assert.equal(forbiddenAppShell.test(layoutText), false, 'Forbidden decoration in Layout.tsx');
});

test('Regression guards: MapView configures maxZoom and web/src never sends per_page > 100 or stale /admin/attendance/override', () => {
  const mapViewText = fs.readFileSync(path.join(srcRoot, 'components', 'ui', 'MapView.tsx'), 'utf8');
  assert.match(mapViewText, /L\.map\([\s\S]*maxZoom:\s*\d+/);

  for (const file of collectFiles(srcRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/per_page\s*:\s*(\d+)/g)) {
      const value = Number(match[1]);
      assert.ok(value >= 1 && value <= 100, `per_page=${value} exceeds OpenAPI max 100 in ${path.relative(webRoot, file)}`);
    }
    assert.equal(text.includes('/admin/attendance/override'), false, `Stale attendance override route in ${path.relative(webRoot, file)}`);
  }
});
