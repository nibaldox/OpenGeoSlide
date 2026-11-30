// Utilidades de las pruebas del informe PDF del muro: el informe real del motor para un ejemplo publicado y el escritor de
// bytes con las fuentes del disco. Sin el WASM generado (`build-wasm.sh`), las pruebas que las usan se omiten con `skipIf`.

import { readFileSync } from 'node:fs';
import type { FontLoader } from '../../report/writer';
import { realReport } from '../views/testReports';
import type { Doc } from '../form';
import { buildWallReportPdfWith, type WallPdf } from './pdf';
import type { WallReportInput } from './types';

export const loadFont: FontLoader = async (file) => new Uint8Array(readFileSync(new URL(`../../../public/fonts/${file}`, import.meta.url)));

export const FIXED_DATE = '2026-11-30T12:00:00Z';

/** Los ejemplos publicados de cada tipo (el archivo de `wall/examples/`). */
export const EXAMPLE_BY_KIND = {
  cantilever_retaining: 'craig_ejemplo_6_4',
  soldier_pile_lagging: 'fhwa_ejemplo_1',
  earth_thrust: 'kramer_ejemplo_11_1',
  cantilever_sheet_pile: 'das_tablestaca',
} as const;

export function exampleDoc(name: string): Doc {
  return JSON.parse(readFileSync(new URL(`../examples/${name}.ogw.json`, import.meta.url), 'utf8')) as Doc;
}

/** La entrada del informe de un ejemplo: su documento, el informe real del motor y una fecha fija. */
export async function exampleInput(name: string, source?: string): Promise<WallReportInput> {
  return { doc: exampleDoc(name), report: await realReport(name), generatedAt: FIXED_DATE, source };
}

export async function pdfOf(input: WallReportInput, compress = false): Promise<{ pdf: WallPdf; raw: string }> {
  const pdf = await buildWallReportPdfWith(input, { loadFont, compress });
  return { pdf, raw: Buffer.from(await pdf.blob.arrayBuffer()).toString('latin1') };
}
