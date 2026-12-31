// Aplica los candidatos del bloque 14 a db.json. Sin --apply solo muestra lo que cambiaría.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const dbPath = path.join(root, 'db.json');
const research = JSON.parse(fs.readFileSync(path.join(root, 'research', 'catalog-expansion', 'block-14-chevrolet-filtros-mann.json'), 'utf8'));
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
const sources = new Map(research.sources.map((s) => [s.id, s]));
const isPlaceholder = (r) => /verificar|por motor|por modelo|segun /i.test(r);
let changed = 0;

for (const c of research.candidates) {
  const source = sources.get(c.sourceId);
  if (!source) throw new Error(`Falta la fuente ${c.sourceId}`);
  for (let year = c.años[0]; year <= c.años[1]; year++) {
    const key = `chevrolet-${c.modelo}-${year}`;
    const vehicle = db[key];
    if (!vehicle) continue;
    if (c.motorContiene && !String(vehicle.info).includes(c.motorContiene)) continue;
    for (const list of Object.values(vehicle.categories)) {
      for (const part of list) {
        if (part.cat !== c.categoria) continue;
        const refs = part.refs || [];
        if (!refs.some((r) => r.s === 'verify' && isPlaceholder(r.r))) continue;
        part.refs = [
          ...c.referencias.map((r) => ({ r, s: 'candidate' })),
          ...refs.filter((r) => !(r.s === 'verify' && isPlaceholder(r.r))),
        ];
        part.details = part.details ? `${part.details} · ${c.aplicabilidad}` : c.aplicabilidad;
        part.links = [{ t: `${source.publisher} ${c.mannCode}`, u: source.url }, ...(part.links || [])];
        changed++;
        console.log(`${key} · ${c.categoria} → ${c.referencias.join(', ')}`);
      }
    }
  }
}
console.log(`${changed} componentes ${apply ? 'actualizados' : 'por actualizar (dry-run)'}`);
if (apply) fs.writeFileSync(dbPath, JSON.stringify(db));
