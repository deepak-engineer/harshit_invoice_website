import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(sharedRoot, '..', '..');

test('formatINR formats integer paise without floating-point rounding drift', async () => {
  // Load via TypeScript strip-types in Node 22/24!
  const mod = await import('../src/formatters.ts');
  assert.equal(mod.formatINR(0), '₹0.00');
  assert.equal(mod.formatINR(100), '₹1.00');
  assert.equal(mod.formatINR(30000), '₹300.00');
  assert.equal(mod.formatINR(12345678), '₹1,23,456.78');
  assert.equal(mod.formatINR(-505), '-₹5.05');
  assert.equal(mod.paiseFromRupeesString('1234.56'), 123456);
  assert.equal(mod.paiseFromRupeesString('19.9'), 1990);
  assert.throws(() => mod.paiseFromRupeesString('19.999'));
});

test('toIstDate converts UTC instants cleanly to Asia/Kolkata dates', async () => {
  const mod = await import('../src/formatters.ts');
  // 2026-12-16T18:35:00Z is 2026-12-17 00:05 IST!
  assert.equal(mod.toIstDate('2026-12-16T18:35:00Z'), '2026-12-17');
  // 2026-12-16T18:20:00Z is 2026-12-16 23:50 IST!
  assert.equal(mod.toIstDate('2026-12-16T18:20:00Z'), '2026-12-16');
});

test('Zod schemas reject unknown fields strictly matching OpenAPI additionalProperties: false', async () => {
  const schemas = await import('../src/schemas.ts');
  const valid = schemas.CreateExpenseSchema.safeParse({
    category: 'Travel',
    amount_paise: 45000,
    expense_date: '2026-12-16',
  });
  assert.equal(valid.success, true);

  const extra = schemas.CreateExpenseSchema.safeParse({
    category: 'Travel',
    amount_paise: 45000,
    expense_date: '2026-12-16',
    emp_id: 999, // IDOR injection field must be rejected
  });
  assert.equal(extra.success, false);
});

test('Generated OpenAPI client covers every operationId defined in docs/openapi.yaml', () => {
  const doc = YAML.parse(fs.readFileSync(path.join(repoRoot, 'docs', 'openapi.yaml'), 'utf8'));
  const opIds = [];
  for (const methods of Object.values(doc.paths)) {
    for (const [m, op] of Object.entries(methods)) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) {
        opIds.push(op.operationId);
      }
    }
  }

  // Re-run generator and check generated file includes every operationId cleanly
  execFileSync(process.execPath, [path.join(sharedRoot, 'scripts', 'generate-from-openapi.mjs')], {
    cwd: sharedRoot,
    stdio: 'pipe',
  });
  const clientCode = fs.readFileSync(path.join(sharedRoot, 'src', 'generated', 'client.ts'), 'utf8');
  for (const id of opIds) {
    assert.ok(clientCode.includes(`public ${id}(`), `Missing generated method for ${id}`);
  }
});

test('CronsApiClient parses standardized {error:{code,message,fields}} envelope on non-2xx', async () => {
  const { CronsApiClient, CronsApiError } = await import('../src/generated/client.ts');
  const client = new CronsApiClient({
    baseUrl: 'https://example.test/api/v1',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'FORBIDDEN',
            message: 'Access denied',
            fields: { id: 'Not owned by actor' },
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
  });

  await assert.rejects(
    () => client.getEmployeeById(2),
    (err) => {
      assert.ok(err instanceof CronsApiError);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'FORBIDDEN');
      assert.deepEqual(err.fields, { id: 'Not owned by actor' });
      return true;
    }
  );
});
