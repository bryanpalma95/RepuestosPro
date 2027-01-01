// Pasa a su motor los códigos ya encontrados: cuando un candidato de research/catalog-expansion se aplicó con
// motorContiene y ese texto identifica un solo motor del vehículo, copia el código al espacio de ese motor
// (part.byEngine). El código general de la pieza se mantiene. Idempotente.
// Uso: node tools/migrate_refs_to_engines.mjs [--apply]
import fs from 'node:fs';
import path from 'node:path';
import { loadEngineVersions, enginesOf, findEngine } from './engines.mjs';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const dbPath = path.join(root, 'db.json');
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const versiones = loadEngineVersions(root);
const norm = (r) => String(r).toUpperCase().replace(/\s+/g, '');
const dir = path.join(root, 'research/catalog-expansion');
let moved = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const research = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  if (!Array.isArray(research.candidates)) continue;
  const sources = new Map((research.sources || []).map((s) => [s.id, s]));
  for (const c of research.candidates) {
    if (!c.motorContiene || !Array.isArray(c.años)) continue;
    const source = c.sourceId ? sources.get(c.sourceId) : { publisher: c.fuente, url: c.url };
    if (!source || !source.url) continue;
    const label = c.sourceId ? `${source.publisher} ${c.codigo}` : c.fuente;
    const main = c.codigo || (c.referencias || [])[0];
    if (!main) continue;
    for (let year = c.años[0]; year <= c.años[1]; year++) {
      const vehicle = db[`${c.marca}-${c.modelo}-${year}`];
      if (!vehicle || !String(vehicle.info).includes(c.motorContiene)) continue;
      const engines = enginesOf(vehicle, versiones);
      const engine = engines.length ? findEngine(engines, c.motorContiene) : null;
      if (!engine) continue;
      for (const part of Object.values(vehicle.categories).flat()) {
        if (part.cat !== c.categoria) continue;
        const ref = (part.refs || []).find((r) => norm(r.r) === norm(main) && (r.s === 'candidate' || r.s === 'confirmed'));
        if (!ref) continue;
        part.byEngine = part.byEngine || {};
        if (part.byEngine[engine.id]) continue;
        const codes = [...new Set([main, ...(c.referencias || [])])];
        part.byEngine[engine.id] = { refs: codes.map((r) => ({ r, s: ref.s })), details: c.aplicabilidad, links: [{ t: label, u: source.url }] };
        moved++;
      }
    }
  }
}
console.log(`${moved} códigos ${apply ? 'pasados' : 'por pasar (dry-run)'} al espacio de su motor`);
if (apply && moved) fs.writeFileSync(dbPath, JSON.stringify(db));
