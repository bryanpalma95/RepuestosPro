import assert from 'node:assert/strict';
import fs from 'node:fs';

const db = JSON.parse(fs.readFileSync('db.json', 'utf8'));
const files = fs.readdirSync('research/catalog-expansion').filter((f) => /propagacion-por-motor/.test(f));
const report = { asignaciones: files.flatMap((f) => JSON.parse(fs.readFileSync(`research/catalog-expansion/${f}`, 'utf8')).asignaciones) };
assert.ok(report.asignaciones.length > 0);
for (const a of report.asignaciones) {
  const parts = Object.values(db[a.vehiculo].categories).flat().filter((p) => p.cat === a.categoria);
  // Un dato de ficha oficial puede reemplazar después al código copiado.
  if (parts.some((p) => (p.refs || []).some((r) => r.s === 'candidate' || r.s === 'confirmed') && !(p.refs || []).some((r) => r.s === 'engine-inferred'))) continue;
  const part = parts.find((p) => (p.refs || []).some((r) => r.s === 'engine-inferred'));
  assert.ok(part, `${a.vehiculo} ${a.categoria} sin código copiado`);
  assert.match(part.details, /sin verificar/);
  assert.equal(db[a.vehiculo].info, db[a.copiadoDe].info, 'mismo texto de motor');
}
console.log(`ok ${report.asignaciones.length} asignaciones por motor`);
