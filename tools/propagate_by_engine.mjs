// Propaga códigos ya encontrados a otros vehículos de la MISMA marca con el MISMO texto de motor.
// Uso: node tools/propagate_by_engine.mjs [--apply] [--max-models=N] [--report=archivo.json]
// Solo piezas que dependen del motor (no frenos ni filtros de aire o cabina, que dependen de la carrocería).
// Los códigos copiados quedan con estado 'engine-inferred' (deducido por motor, sin verificar en una ficha).
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const maxModels = Number((process.argv.find((a) => a.startsWith('--max-models=')) || '=8').split('=')[1]);
const reportArg = process.argv.find((a) => a.startsWith('--report='));
const dbPath = path.join(root, 'db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const CATS = new Set(['Filtro Aceite', 'Bujias', 'Bobina', 'Termostato', 'Bomba Agua', 'Sensor Cigueñal', 'Sensor Arbol Levas']);
const SOURCE_STATUSES = new Set(['confirmed', 'candidate']);
const isPlaceholder = (r) => /verificar|por motor|por modelo|segun /i.test(r);
const norm = (r) => String(r).toUpperCase().replace(/\s+/g, '').replace(/\(.*?\)/g, '');

const groups = new Map();
for (const [key, vehicle] of Object.entries(db)) {
  const m = key.match(/^(.*)-(\d{4})$/);
  const model = m[1];
  const brand = model.startsWith('mercedes-benz') ? 'mercedes-benz' : model.split('-')[0];
  for (const list of Object.values(vehicle.categories)) {
    for (const part of list) {
      if (!CATS.has(part.cat)) continue;
      const gk = `${brand}|${vehicle.info}|${part.cat}`;
      if (!groups.has(gk)) groups.set(gk, { models: new Set(), donors: [], recipients: [] });
      const g = groups.get(gk);
      g.models.add(model);
      const refs = part.refs || [];
      const real = refs.filter((r) => r.r && !isPlaceholder(r.r) && SOURCE_STATUSES.has(r.s));
      if (refs.some((r) => isPlaceholder(r.r))) g.recipients.push({ key, part });
      else if (real.length && !refs.some((r) => r.s === 'engine-inferred')) g.donors.push({ key, part, real });
    }
  }
}

const report = [];
const skipped = { generic: 0, conflict: 0, noDonor: 0 };
let changed = 0;
for (const [gk, g] of groups) {
  if (!g.recipients.length) continue;
  if (!g.donors.length) { skipped.noDonor += g.recipients.length; continue; }
  if (g.models.size > maxModels) { skipped.generic += g.recipients.length; continue; }
  const primaries = new Set(g.donors.map((d) => norm(d.real[0].r)));
  if (primaries.size > 1) { skipped.conflict += g.recipients.length; continue; }
  const yr = (k) => Number(k.slice(-4));
  const lo = Math.min(...g.donors.map((d) => yr(d.key))) - 2, hi = Math.max(...g.donors.map((d) => yr(d.key))) + 2;
  const donor = g.donors[0];
  const donorRefs = donor.real.map((r) => r.r);
  const link = (donor.part.links || [])[0];
  const multi = /\/|,/.test(gk.split('|')[1]);
  const note = `Deducido por motor, sin verificar en ficha: mismo texto de motor y mismo código que ${donor.key}` + (multi ? '; este vehículo lista varios motores, confirma cuál lleva antes de vender' : '');
  for (const rcp of g.recipients) {
    if (yr(rcp.key) < lo || yr(rcp.key) > hi) { skipped.years = (skipped.years || 0) + 1; continue; }
    const refs = rcp.part.refs || [];
    rcp.part.refs = [...refs.filter((r) => !isPlaceholder(r.r)), ...donorRefs.map((r) => ({ r, s: 'engine-inferred' }))];
    rcp.part.details = rcp.part.details ? `${rcp.part.details} · ${note}` : note;
    if (link && !(rcp.part.links || []).some((l) => l.u === link.u)) rcp.part.links = [...(rcp.part.links || []), link];
    report.push({ variosMotores: multi, vehiculo: rcp.key, categoria: rcp.part.cat, motor: gk.split('|')[1], codigos: donorRefs, copiadoDe: donor.key, fuenteDelOrigen: link ? link.u : '' });
    changed++;
  }
}
console.log(`${changed} componentes ${apply ? 'actualizados' : 'por actualizar (dry-run)'}; omitidos: ${JSON.stringify(skipped)}`);
if (reportArg) fs.writeFileSync(path.resolve(root, reportArg.split('=')[1]), JSON.stringify({ metadata: { title: 'Propagación por motor (sin verificar)', generatedAt: new Date().toISOString().slice(0, 10), maxModels, categorias: [...CATS], regla: 'Año del vehículo dentro de los años con dato ±2. Misma marca y mismo texto de motor; si el texto nombra varios motores, el detalle lo advierte; todos los vehículos con dato coinciden en el código principal; grupos de hasta maxModels modelos. Estado engine-inferred.' }, asignaciones: report }, null, 1));
if (apply) fs.writeFileSync(dbPath, JSON.stringify(db));
