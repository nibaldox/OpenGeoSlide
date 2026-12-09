// HUD, chip, CSV y contenido del informe del muro continuo anclado (MB3-E9 E-5). Puro. La 0.3 no tiene un FS global y no se inventa uno: el HUD dice cuántas filas hay, la
// carga tributaria mayor (la de diseño) y el momento de diseño, y con `basal` el FS de fondo con su mínimo; el chip es `warn` si alguna fila no es factible, si `basal.ok` es
// falso o si hay levantamiento en la viga, y si no, el tono de «calculado». Nunca `ok`, y el chip nunca trae un FS.

import type { Doc } from '../../form';
import type { WallHud } from '../../views/runModel';
import type { WallRunStatus } from '../../views/types';
import type { AnchoredReport } from '../types03';
import { CONTENTS_03, dec } from './results03';

export const contents03: readonly string[] = CONTENTS_03;

const HUD_TITLE = 'Muro continuo anclado';
const METHOD_TEXT: Readonly<Record<string, string>> = { das_chang: 'Das y Chang', terzaghi: 'Terzaghi', bjerrum_eide: 'Bjerrum y Eide' };

const rowsText = (n: number): string => (n === 1 ? '1 fila' : `${n} filas`);

/** El FS de fondo con su mínimo («FS fondo = 1,44 (mín. 1,5)»); sin levantamiento neto (`terzaghi`) no hay FS y lo dice. */
const basalText = (b: NonNullable<AnchoredReport['basal']>): string => (b.fs === null ? `FS fondo: sin levantamiento neto (mín. ${dec(b.fs_min, 1)})` : `FS fondo = ${dec(b.fs, 2)} (mín. ${dec(b.fs_min, 1)})`);

export function hud03(report: AnchoredReport): WallHud | null {
  const n = report.rows.length;
  if (n === 0) return null;
  const anchors = report.loads.tributary.anchors;
  const tMax = Math.max(...anchors);
  const tRow = anchors.indexOf(tMax) + 1;
  const infeasible = report.rows.filter((r) => !r.feasible).length;
  const mDesign = `${dec(report.wall.m_design, 1)} kN·m/m`;
  const parts = [rowsText(n), `T máx = ${dec(tMax, 1)} kN/m`, `M diseño = ${mDesign}`, ...(report.basal ? [basalText(report.basal)] : [])];
  const b = report.basal;
  const notes: string[] = [];
  if (report.wall.beam.uplift) notes.push('Hay levantamiento en la viga continua: las cargas de diseño siguen siendo las tributarias.');
  if (b && !b.ok) notes.push('El FS de fondo queda bajo el mínimo: es un aviso, no un error del documento.');
  return {
    title: HUD_TITLE,
    compact: parts.join(' · '),
    compactParts: parts.map((text) => ({ text, optional: false })),
    lines: [
      { label: 'Filas', value: String(n), detail: infeasible === 0 ? `${n} factibles` : `${n - infeasible} factibles, ${infeasible} no` },
      { label: 'T máx', value: `${dec(tMax, 1)} kN/m`, detail: `fila ${tRow}, carga tributaria de diseño` },
      { label: 'M diseño', value: mDesign, detail: 'viga continua' },
      ...(b ? [{ label: 'FS fondo', value: dec(b.fs, 2), detail: `mín. ${dec(b.fs_min, 1)} · ${METHOD_TEXT[b.method] ?? b.method}` }] : []),
    ],
    verdict: infeasible === 0 ? 'Todas las filas son factibles.' : infeasible === 1 ? '1 fila no factible' : `${infeasible} filas no factibles`,
    notes,
    warnings: report.warnings.length,
  };
}

/** Chip de un cálculo vigente: «Calculado» (tono neutro) o `warn` con la causa y, si hay más, «y N más» (el `title` las dice todas). */
export function status03(report: AnchoredReport): Pick<WallRunStatus, 'text' | 'title' | 'tone'> {
  const infeasible = report.rows.filter((r) => !r.feasible).length;
  const causes: string[] = [];
  if (infeasible > 0) causes.push(infeasible === 1 ? '1 fila no factible' : `${infeasible} filas no factibles`);
  if (report.basal && !report.basal.ok) causes.push('FS de fondo bajo el mínimo');
  if (report.wall.beam.uplift) causes.push('levantamiento en la viga');
  if (causes.length === 0) {
    const n = report.rows.length;
    return { text: 'Calculado', tone: 'neutral', title: `Calculado: ${n === 1 ? '1 fila factible' : `${n} filas factibles`}, sin levantamiento` };
  }
  return {
    text: causes.length === 1 ? `Calculado · ${causes[0]}` : `Calculado · ${causes[0]} y ${causes.length - 1} más`,
    tone: 'warn',
    title: `Calculado: ${causes.join('; ')}`,
  };
}

const fileSlug = (text: unknown): string =>
  (typeof text === 'string' ? text : '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'muro';
const metaId = (doc: Doc): unknown => (typeof doc.meta === 'object' && doc.meta !== null && !Array.isArray(doc.meta) ? (doc.meta as Doc).id : undefined);

/** Botón «Cargas por anclaje (CSV)» y su archivo `<slug>-cargas.csv`; los bytes los da `wallEngine.alternativesCsv` (el slug es el de `fileSlug` de `wall/io.ts`, sin importarlo: ver «Peso» en `../module.ts`). */
export const csv03 = { label: 'Cargas por anclaje (CSV)', fileName: (doc: Doc): string => `${fileSlug(metaId(doc))}-cargas.csv` } as const;
