import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const engines = JSON.parse(fs.readFileSync(new URL('../db-engines.json', import.meta.url), 'utf8')).versiones;

function catalogPage() {
  const html = fs.readFileSync(new URL('../catalogo.html', import.meta.url), 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const elements = new Map();
  const element = () => ({ innerHTML: '', textContent: '', style: {}, value: '', dataset: {}, appendChild() {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, classList: { add() {}, remove() {}, toggle() {} } });
  const document = {
    getElementById: (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
    querySelector: () => element(),
    querySelectorAll: () => [],
    createElement: () => element(),
    addEventListener() {},
    documentElement: { dataset: {} },
  };
  const never = () => new Promise(() => {});
  const location = { hash: '', pathname: '/catalogo.html', search: '' };
  const history = { pushState: (state, title, url) => { location.hash = String(url).startsWith('#') ? url : ''; } };
  const context = { document, fetch: never, localStorage: { getItem: () => null, setItem() {} }, navigator: {}, window: { addEventListener() {} }, location, history, console, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(script, context);
  return { context, elements };
}

test('cada texto de motor con varios motores existe en db.json y sus ids no se repiten', () => {
  const db = JSON.parse(fs.readFileSync(new URL('../db.json', import.meta.url), 'utf8'));
  const infos = new Set(Object.values(db).map((v) => v.info));
  for (const [text, list] of Object.entries(engines)) {
    assert.ok(infos.has(text), text);
    assert.ok(list.length >= 2, text);
    assert.equal(new Set(list.map((e) => e.id)).size, list.length, text);
  }
});

test('los espacios por motor usan ids de su vehículo', () => {
  const db = JSON.parse(fs.readFileSync(new URL('../db.json', import.meta.url), 'utf8'));
  let slots = 0;
  for (const [key, v] of Object.entries(db)) {
    const ids = new Set((engines[v.info] || []).map((e) => e.id));
    for (const part of Object.values(v.categories).flat()) {
      for (const id of Object.keys(part.byEngine || {})) {
        assert.ok(ids.has(id), `${key} ${part.cat} ${id}`);
        assert.ok(part.byEngine[id].refs.length > 0);
        slots++;
      }
    }
  }
  assert.ok(slots > 0);
});

test('la ficha muestra el código del motor elegido', () => {
  const { context, elements } = catalogPage();
  const info = '1.6L G4FG / 2.0L G4NA / 1.6T G4FP';
  context.ENGINES = engines;
  vm.runInContext(`ENGINES = globalThis.ENGINES; DATA = {
    'kia-demo-2020': { name: 'Kia Demo — 2020', info: ${JSON.stringify(info)}, categories: { Motor: [
      { cat: 'Termostato', name: 'Termostato', refs: [{ r: 'Verificar por motor', s: 'verify' }],
        byEngine: { '2-0l-g4na': { refs: [{ r: 'TX 206 88D', s: 'candidate' }], details: 'ficha', links: [] } } } ] } } };
    dataLoaded = true; buildReferenceIndex();`, context);
  vm.runInContext(`showDetail(DATA['kia-demo-2020'])`, context);
  const header = elements.get('detailHeader').innerHTML;
  assert.match(header, /1\.6L G4FG/);
  assert.match(header, /2\.0L G4NA/);
  let grid = elements.get('partsGrid').innerHTML;
  assert.match(grid, /Por motor/);
  assert.match(grid, /2\.0L G4NA: <span class="part-ref">TX 206 88D/);
  vm.runInContext(`selectEngine('2-0l-g4na')`, context);
  grid = elements.get('partsGrid').innerHTML;
  assert.match(grid, /data-ref="TX 206 88D"/);
  vm.runInContext(`selectEngine('1-6l-g4fg')`, context);
  grid = elements.get('partsGrid').innerHTML;
  assert.match(grid, /title="Verificar por motor">Sin código verificado/);
  assert.equal(vm.runInContext(`findVehiclesByRef('TX 206 88D').size`, context), 1);
  assert.match(grid, /Sin código verificado/);
  assert.match(elements.get('detailHeader').innerHTML, /0 de 1<\/strong> piezas con código para este motor/);
});

test('la ficha permite cambiar de año, filtrar piezas y copiar el código', async () => {
  const { context, elements } = catalogPage();
  vm.runInContext(`DATA = {
    'kia-demo-2019': { name: 'Kia Demo — 2019', info: '1.4L', categories: { Motor: [
      { cat: 'Filtro Aceite', name: 'Filtro', refs: [{ r: 'W 811/80', s: 'candidate' }] },
      { cat: 'Bujias', name: 'Bujías', refs: [{ r: 'Verificar por motor', s: 'verify' }] } ] } },
    'kia-demo-2020': { name: 'Kia Demo — 2020', info: '1.4L', categories: {} } };
    dataLoaded = true; buildReferenceIndex();`, context);
  await vm.runInContext(`loadVehicle('kia-demo-2019')`, context);
  assert.equal(context.location.hash, '#kia-demo-2019');
  const header = elements.get('detailHeader').innerHTML;
  assert.match(header, /year-chip on" onclick="loadVehicle\('kia-demo-2019'\)">2019/);
  assert.match(header, /loadVehicle\('kia-demo-2020'\)">2020/);
  assert.match(header, /1 de 2<\/strong> piezas con código/);
  let grid = elements.get('partsGrid').innerHTML;
  assert.match(grid, /data-ref="W 811\/80"/);
  vm.runInContext(`setPartFilter('pending')`, context);
  grid = elements.get('partsGrid').innerHTML;
  assert.doesNotMatch(grid, /W 811\/80/);
  assert.match(grid, /Bujías/);
  vm.runInContext(`setPartFilter('all')`, context);
});

test('el adaptador del taller entrega el código del motor del vehículo', async () => {
  const db = {
    'kia-demo-2020': { name: 'Kia Demo — 2020', info: '1.6L G4FG / 2.0L G4NA / 1.6T G4FP', categories: { Motor: [
      { cat: 'Termostato', name: 'Termostato', refs: [{ r: 'Verificar por motor', s: 'verify' }],
        byEngine: { '2-0l-g4na': { refs: [{ r: 'TX 206 88D', s: 'candidate' }] } } }] } },
  };
  const files = { 'db.json': db, 'db-compat.json': {}, 'db-engines.json': { versiones: engines } };
  const window = { fetch: async (url) => ({ ok: true, json: async () => files[url] }) };
  vm.runInNewContext(fs.readFileSync(new URL('../catalog-adapter.js', import.meta.url), 'utf8'), { window });
  const result = await window.CatalogAdapter.findCompatibleParts({ marca: 'Kia', modelo: 'Demo', anio: 2020, motor: 'G4NA' });
  assert.equal(result.match.engineId, '2-0l-g4na');
  assert.equal(result.parts[0].references[0].code, 'TX 206 88D');
  const other = await window.CatalogAdapter.findCompatibleParts({ marca: 'Kia', modelo: 'Demo', anio: 2020, motor: 'G4FG' });
  assert.equal(other.parts[0].references[0].code, 'Verificar por motor');
  assert.equal(other.parts[0].referencesByEngine[0].engine, '2.0L G4NA');
  const search = await window.CatalogAdapter.searchParts('TX 206', { mode: 'broad' });
  assert.equal(search.total, 1);
});
