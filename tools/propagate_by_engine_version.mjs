// Propaga códigos por código de motor exacto hacia el espacio de ese motor (part.byEngine) en vehículos de varios motores.
// Uso: node tools/propagate_by_engine_version.mjs [--apply] [--report=archivo.json]
// Origen: vehículos de un solo motor con ese código, o espacios byEngine ya llenos, con dato de ficha (no copiado).
// Regla: misma marca, mismo código de motor y mismo tipo de pieza; todos los orígenes coinciden en el código principal;
// año del destino dentro de los años con dato ±2. Los códigos copiados quedan con estado engine-inferred.
import fs from 'node:fs';
import path from 'node:path';
import { loadEngineVersions, enginesOf, allEngineCodes, singleEngineCode } from './engines.mjs';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const reportArg = process.argv.find((a) => a.startsWith('--report='));
const dbPath = path.join(root, 'db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const versiones = loadEngineVersions(root);
const codes = allEngineCodes(versiones);
const CATS = new Set(['Filtro Aceite', 'Bujias', 'Bobina', 'Termostato', 'Bomba Agua', 'Sensor Cigueñal', 'Sensor Arbol Levas']);
// Modelos donde la ficha oficial revisada no muestra la pieza para ese motor: no se copian códigos ahí.
const EXCLUDE = new Set(['subaru-xv|Termostato', 'subaru-outback|Termostato']);
const isPlaceholder = (r) => /verificar|por motor|por modelo|segun /i.test(r);
const isSourced = (r) => r.r && !isPlaceholder(r.r) && (r.s === 'confirmed' || r.s === 'candidate');
const norm = (r) => String(r).toUpperCase().replace(/\(.*?\)/g, '').replace(/\s+/g, '');
const brandOf = (key) => (key.startsWith('mercedes-benz') ? 'mercedes-benz' : key.split('-')[0]);
const yearOf = (key) => Number(key.slice(-4));

const groups = new Map();
const group = (k) => { if (!groups.has(k)) groups.set(k, { donors: [], slots: [] }); return groups.get(k); };
for (const [key, vehicle] of Object.entries(db)) {
  const engines = enginesOf(vehicle, versiones);
  const single = engines.length ? null : singleEngineCode(vehicle, versiones, codes);
  for (const part of Object.values(vehicle.categories).flat()) {
    if (!CATS.has(part.cat)) continue;
    const refs = part.refs || [];
    if (single) {
      const real = refs.filter(isSourced);
      if (real.length && !refs.some((r) => r.s === 'engine-inferred')) group(`${brandOf(key)}|${single}|${part.cat}`).donors.push({ key, refs: real, links: part.links || [], label: single });
      continue;
    }
    for (const e of engines) {
      if (!e.code) continue;
      const g = group(`${brandOf(key)}|${e.code}|${part.cat}`);
      const slot = part.byEngine && part.byEngine[e.id];
      const real = slot ? slot.refs.filter(isSourced) : [];
      if (real.length) g.donors.push({ key, refs: real, links: slot.links || [], label: e.label });
      else if (!slot && refs.some((r) => isPlaceholder(r.r)) && !EXCLUDE.has(`${key.slice(0, -5)}|${part.cat}`)) g.slots.push({ key, part, engine: e });
    }
  }
}

const report = [];
const skipped = { conflict: 0, noDonor: 0, years: 0 };
let changed = 0;
for (const [gk, g] of groups) {
  if (!g.slots.length) continue;
  if (!g.donors.length) { skipped.noDonor += g.slots.length; continue; }
  if (new Set(g.donors.map((d) => norm(d.refs[0].r))).size > 1) { skipped.conflict += g.slots.length; continue; }
  const lo = Math.min(...g.donors.map((d) => yearOf(d.key))) - 2;
  const hi = Math.max(...g.donors.map((d) => yearOf(d.key))) + 2;
  const donor = g.donors[0];
  for (const s of g.slots) {
    const y = yearOf(s.key);
    if (y < lo || y > hi) { skipped.years++; continue; }
    s.part.byEngine = s.part.byEngine || {};
    s.part.byEngine[s.engine.id] = {
      refs: donor.refs.map((r) => ({ r: r.r, s: 'engine-inferred' })),
      details: `Deducido por motor, sin verificar en ficha: mismo código de motor (${s.engine.code}) y mismo código que ${donor.key}`,
      links: donor.links.slice(0, 1),
    };
    report.push({ vehiculo: s.key, categoria: s.part.cat, motor: s.engine.label, codigos: donor.refs.map((r) => r.r), copiadoDe: donor.key, fuenteDelOrigen: (donor.links[0] || {}).u || '' });
    changed++;
  }
}
console.log(`${changed} espacios de motor ${apply ? 'llenados' : 'por llenar (dry-run)'}; omitidos: ${JSON.stringify(skipped)}`);
if (reportArg) fs.writeFileSync(path.resolve(root, reportArg.split('=')[1]), JSON.stringify({ metadata: { title: 'Propagación por código de motor exacto (sin verificar)', generatedAt: new Date().toISOString().slice(0, 10), categorias: [...CATS], regla: 'Misma marca, mismo código de motor y mismo tipo de pieza; todos los orígenes coinciden en el código principal; año dentro de los años con dato ±2. Se guarda en el espacio de ese motor con estado engine-inferred.' }, asignaciones: report }, null, 1));
if (apply) fs.writeFileSync(dbPath, JSON.stringify(db));
