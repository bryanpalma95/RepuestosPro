// Aplica candidatos de investigación (bloques 14+) a db.json.
// Uso: node tools/apply_research_candidates.mjs research/catalog-expansion/block-15-....json [--apply]
// Reemplaza solo textos "Verificar ..." y agrega el código de pieza (MANN, Brembo) como referencia,
// para que el índice de compatibilidad del catálogo cruce vehículos que comparten la misma pieza.
import fs from 'node:fs';
import path from 'node:path';
import { loadEngineVersions, enginesOf, findEngine } from './engines.mjs';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!files.length) throw new Error('Indica uno o más archivos de investigación');
const dbPath = path.join(root, 'db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const isPlaceholder = (r) => /verificar|por motor|por modelo|segun /i.test(r);
// Un código copiado por motor (sin verificar) cede su lugar a un dato leído en una ficha oficial.
const isReplaceable = (ref) => isPlaceholder(ref.r) || ref.s === 'engine-inferred';
const INFERRED_NOTE = /\s*(·\s*)?Deducido por motor, sin verificar en ficha[^·]*/;
const norm = (r) => String(r).toUpperCase().replace(/\s+/g, '');
let changed = 0;
const versiones = loadEngineVersions(root);

// Candidato con motorVersion en un vehículo de varios motores: se guarda en part.byEngine[motor] y no toca el código general.
function applyToEngine(vehicle, part, c, engine, newRefs, source, label, key) {
  part.byEngine = part.byEngine || {};
  const slot = part.byEngine[engine.id] || { refs: [] };
  const real = slot.refs.filter((r) => !isReplaceable(r));
  const have = new Set(real.map((r) => norm(r.r)));
  const toAdd = newRefs.filter((r) => !have.has(norm(r)));
  if (!toAdd.length && real.length === slot.refs.length) return false;
  if (real.length && !toAdd.length) return false;
  slot.refs = [...real, ...toAdd.map((r) => ({ r, s: 'candidate' }))];
  slot.details = c.aplicabilidad;
  slot.links = [{ t: label, u: source.url }];
  part.byEngine[engine.id] = slot;
  console.log(`${key} · ${c.categoria} [${engine.label}] + ${toAdd.join(', ')}`);
  return true;
}

for (const file of files) {
  const research = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8'));
  const sources = new Map((research.sources || []).map((s) => [s.id, s]));
  for (const c of research.candidates) {
    const source = c.sourceId ? sources.get(c.sourceId) : { publisher: c.fuente, url: c.url };
    if (!source || !source.url) throw new Error(`Falta la fuente de ${c.marca}/${c.modelo}/${c.categoria}`);
    const label = c.sourceId ? `${source.publisher} ${c.codigo}` : c.fuente;
    const newRefs = [...(c.referencias || []), ...(c.codigo ? [c.codigo] : [])];
    for (let year = c.años[0]; year <= c.años[1]; year++) {
      const vehicle = db[`${c.marca}-${c.modelo}-${year}`];
      if (!vehicle) continue;
      if (c.motorContiene && !String(vehicle.info).includes(c.motorContiene)) continue;
      const engines = enginesOf(vehicle, versiones);
      const engine = c.motorVersion && engines.length ? findEngine(engines, c.motorVersion) : null;
      if (c.motorVersion && engines.length && !engine) continue;
      for (const list of Object.values(vehicle.categories)) {
        for (const part of list) {
          if (part.cat !== c.categoria) continue;
          if (engine) {
            if (applyToEngine(vehicle, part, c, engine, newRefs, source, label, `${c.marca}-${c.modelo}-${year}`)) changed++;
            continue;
          }
          const refs = part.refs || [];
          const hadPlaceholder = refs.some(isReplaceable);
          const alreadyOurs = (c.referencias || []).length && refs.some((r) => norm(r.r) === norm(c.referencias[0]));
          if (!hadPlaceholder && !alreadyOurs) continue;
          const have = new Set(refs.filter((r) => !isReplaceable(r)).map((r) => norm(r.r)));
          const toAdd = newRefs.filter((r) => !have.has(norm(r)));
          if (!toAdd.length && !hadPlaceholder) continue;
          part.refs = [...refs.filter((r) => !isReplaceable(r)), ...toAdd.map((r) => ({ r, s: 'candidate' }))];
          if (hadPlaceholder) {
            if (part.details) part.details = part.details.replace(INFERRED_NOTE, '').trim() || undefined;
            part.details = part.details ? `${part.details} · ${c.aplicabilidad}` : c.aplicabilidad;
          }
          if (!(part.links || []).some((l) => l.u === source.url)) {
            part.links = [{ t: label, u: source.url }, ...(part.links || [])];
          }
          changed++;
          console.log(`${c.marca}-${c.modelo}-${year} · ${c.categoria} + ${toAdd.join(', ')}`);
        }
      }
    }
  }
}
console.log(`${changed} componentes ${apply ? 'actualizados' : 'por actualizar (dry-run)'}`);
if (apply) fs.writeFileSync(dbPath, JSON.stringify(db));
