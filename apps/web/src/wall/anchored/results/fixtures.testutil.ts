// Informes reales de la 0.3 para las pruebas de T2: los de la costura (`../fixtures/`, generados con el CLI integrado) y los de `./fixtures/` (tres
// documentos más que esta pista generó con `ogs wall`: una fila no factible, levantamiento en la viga y nueve estratos con adherencia por estrato).
// Cada caso trae el documento (texto, como lo calcula `wallEngine.design`) y su informe. Solo de pruebas: no entra al chunk.

import { readFileSync } from 'node:fs';
import type { AnchoredDocument, AnchoredReport } from '../types03';

export interface Case03 {
  name: string;
  text: string;
  doc: AnchoredDocument;
  report: AnchoredReport;
}

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

function load(name: string, dir: string): Case03 {
  const text = read(`${dir}/${name}.ogw.json`);
  return { name, text, doc: JSON.parse(text) as AnchoredDocument, report: JSON.parse(read(`${dir}/${name}.report.json`)) as AnchoredReport };
}

/** El informe de FHWA ej. 1 en la costura no trae su documento en `fixtures/`: se toma el de los datos del motor. */
function fhwa(): Case03 {
  const text = read('../../../../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json');
  return { name: 'fhwa_ejemplo_1', text, doc: JSON.parse(text) as AnchoredDocument, report: JSON.parse(read('../fixtures/fhwa_ejemplo_1.report.json')) as AnchoredReport };
}

export const CASES_03: readonly Case03[] = [
  fhwa(),
  load('tres_filas_napa_basal', '../fixtures'),
  load('fila_no_factible', './fixtures'),
  load('levantamiento', './fixtures'),
  load('nueve_estratos_por_estrato', './fixtures'),
];

/** Los de fondo con otro método (Terzaghi y Bjerrum y Eide): mismo suelo y muro que `tres_filas_napa_basal`, solo cambia `basal`. */
export const BASAL_CASES_03: readonly Case03[] = [load('fondo_terzaghi', './fixtures'), load('fondo_bjerrum_eide', './fixtures')];

export const caseNamed = (name: string): Case03 => {
  const found = CASES_03.find((c) => c.name === name);
  if (!found) throw new Error(`no hay caso ${name}`);
  return found;
};
