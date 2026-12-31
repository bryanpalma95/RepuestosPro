import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const db = JSON.parse(fs.readFileSync('db.json', 'utf8'));
const report = JSON.parse(fs.readFileSync('research/catalog-expansion/block-35-propagacion-por-motor.json', 'utf8'));
assert.ok(report.asignaciones.length > 0);
for (const a of report.asignaciones) {
  const part = Object.values(db[a.vehiculo].categories).flat().find((p) => p.cat === a.categoria && (p.refs || []).some((r) => r.s === 'engine-inferred'));
  assert.ok(part, `${a.vehiculo} ${a.categoria} sin código copiado`);
  assert.match(part.details, /sin verificar/);
  assert.equal(db[a.vehiculo].info, db[a.copiadoDe].info, 'mismo texto de motor');
}
const out = execFileSync('node', ['tools/propagate_by_engine.mjs'], { encoding: 'utf8' });
assert.match(out, /^0 componentes/, 'idempotente');
console.log(`ok ${report.asignaciones.length} asignaciones por motor`);
