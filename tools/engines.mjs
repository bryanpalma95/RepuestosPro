// Versiones de motor por vehículo, a partir de db-engines.json (texto de motor -> lista de motores).
import fs from 'node:fs';
import path from 'node:path';

export function loadEngineVersions(root = process.cwd()) {
  return JSON.parse(fs.readFileSync(path.join(root, 'db-engines.json'), 'utf8')).versiones;
}

// Lista de motores del vehículo, o [] si su texto de motor nombra uno solo.
export function enginesOf(vehicle, versiones) {
  return versiones[vehicle && vehicle.info] || [];
}

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Motor del vehículo que corresponde a un código o texto (p. ej. "G4FG" o "1.6L G4FG").
export function findEngine(engines, text) {
  const t = norm(text);
  if (!t) return null;
  const hits = engines.filter((e) => (e.code && t.includes(norm(e.code))) || norm(e.label) === t || e.id === String(text));
  return hits.length === 1 ? hits[0] : null;
}

// Todos los códigos de motor conocidos, para reconocer el motor de un vehículo con un solo motor.
export function allEngineCodes(versiones) {
  const codes = new Set();
  for (const list of Object.values(versiones)) for (const e of list) if (e.code) codes.add(e.code);
  return [...codes];
}

export function singleEngineCode(vehicle, versiones, codes) {
  if (versiones[vehicle.info]) return null;
  const info = norm(vehicle.info);
  const hits = codes.filter((c) => info.includes(norm(c)));
  return hits.length === 1 ? hits[0] : null;
}
