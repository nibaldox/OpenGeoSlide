// Entrada y resultados del agua de la v0.10 en el informe (F10.10, F10.8, E20b §1): líneas con nombre, grillas, fuente de presión, Hu, B̄, relleno,
// envolvente R, `udl` con exceso, método del desembalse y `pore_excess` por dovela. Puro y sin DOM: `content.ts` arma las secciones con estas tablas y el PDF las
// dibuja. Todo es condicional: un modelo sin estos campos produce los mismos bloques que antes (identidad byte a byte de los informes anteriores).

import { V10_TEXT } from '../editor/panels/waterV10Form';
import { QUANTITY_LABEL } from '../editor/state/waterNamed';
import type { ModelDoc } from '../editor/types';
import type { Material, MethodKind, MethodReport, RapidDrawdown } from '../engine/types';
import { RD_METHOD_LABELS } from '../editor/state/rapidDrawdown';

const DASH = '—';
const present = (v: unknown): boolean => v !== undefined && v !== null;

/** Los formateadores numéricos del informe (`fmt` y `fmtParam` de `content.ts`): se reciben para no importar valores de `content.ts` (ciclo). */
export interface WaterFmt {
  fmt: (n: number | null | undefined, digits?: number) => string;
  fmtParam: (n: number | null | undefined) => string;
}

export interface WaterUnits {
  stress: string;
  length: string;
}

/** Tabla simple del informe (la forma de `ReportBlock` `table`, sin importarla de `content.ts` para no cerrar un ciclo de tipos). */
export interface WaterTable {
  title: string;
  header: string[];
  rows: string[][];
}

/** Líneas piezométricas con nombre: id y número de puntos (la línea por defecto se imprime también solo con su número de puntos). `null` sin líneas. */
export function namedLinesTable(model: ModelDoc): WaterTable | null {
  const lines = model.water?.piezometrics;
  if (!Array.isArray(lines) || lines.length === 0) return null;
  return { title: 'Líneas piezométricas con nombre', header: ['Id', 'Puntos'], rows: lines.map((l) => [l.id, String(l.line.length)]) };
}

/** Grillas de presiones: id, cantidad, interpolación, política fuera de la envolvente y número de puntos. `null` sin grillas. */
export function poreGridsTable(model: ModelDoc): WaterTable | null {
  const grids = model.water?.pore_grids;
  if (!Array.isArray(grids) || grids.length === 0) return null;
  return {
    title: 'Grillas de presiones',
    header: ['Id', 'Cantidad', 'Interpolación', 'Fuera de la envolvente', 'Puntos'],
    rows: grids.map((g) => [g.id, QUANTITY_LABEL[g.quantity] ?? String(g.quantity), g.interpolation, g.outside ?? 'error (por defecto)', String(g.points.length)]),
  };
}

/** La fuente de la presión de poros del material (F10.2): una sola. `ru` gana cuando el material lo trae, como en el motor. */
export function pressureSourceText(m: Material, f: WaterFmt): string {
  if (typeof m.pore_grid === 'string') return `Grilla «${m.pore_grid}»`;
  if (typeof m.piezometric === 'string') return m.piezometric === 'dry' ? V10_TEXT.sourceDry : `Línea «${m.piezometric}»`;
  if (typeof m.ru === 'number') return `${V10_TEXT.sourceRu} = ${f.fmtParam(m.ru)}`;
  return V10_TEXT.sourceDefault;
}

const usesLine = (m: Material): boolean => typeof m.pore_grid !== 'string' && m.piezometric !== 'dry' && typeof m.ru !== 'number';

function huText(m: Material, f: WaterFmt): string {
  if (!usesLine(m)) return DASH;
  if (m.hu === 'auto') return 'auto (cos²α)';
  return typeof m.hu === 'number' ? f.fmtParam(m.hu) : '1 (por defecto)';
}

/** `true` si algún material trae un campo de agua de la v0.10 (fuente con nombre, seco o grilla, Hu, B̄, relleno o envolvente R). */
export const hasWaterMaterialFields = (model: ModelDoc): boolean =>
  model.materials.some((m) => present(m.piezometric) || present(m.pore_grid) || present(m.hu) || present(m.bbar) || present(m.bbar_fill) || present(m.drawdown));

/** Agua por material: fuente de presión, Hu, B̄, «su peso genera exceso» y envolvente R del desembalse. `null` si ningún material trae campos de la v0.10. */
export function materialWaterTable(model: ModelDoc, u: WaterUnits, f: WaterFmt): WaterTable | null {
  if (!hasWaterMaterialFields(model)) return null;
  return {
    title: 'Agua por material',
    header: ['Id', 'Fuente de presión', 'Hu', 'B̄', 'Su peso genera exceso (B̄)', 'Envolvente R del desembalse'],
    rows: model.materials.map((m) => [
      m.id,
      pressureSourceText(m, f),
      huText(m, f),
      typeof m.bbar === 'number' ? f.fmtParam(m.bbar) : '0 (por defecto)',
      m.bbar_fill === true ? 'Sí' : 'No',
      m.drawdown ? `c_R = ${f.fmtParam(m.drawdown.c_r)} ${u.stress} · φ_R = ${f.fmtParam(m.drawdown.phi_r)}°` : DASH,
    ]),
  };
}

/** `true` si alguna carga `udl` genera exceso de presión de poros (F10.5): solo entonces la tabla de cargas agrega su columna. */
export const hasExcessLoads = (model: ModelDoc): boolean => (model.loads ?? []).some((l) => l.type === 'udl' && l.excess_pore_pressure === true);

/** Celda «Genera exceso (B̄)» de una carga: «Sí» o «No» en una `udl`, guion en las demás. */
export const loadExcessCell = (l: NonNullable<ModelDoc['loads']>[number]): string => (l.type === 'udl' ? (l.excess_pore_pressure === true ? 'Sí' : 'No') : DASH);

/** Filas de «Datos del modelo» del desembalse: el método y la línea de antes. Vacías sin `analysis.rapid_drawdown`. */
export function rapidDrawdownInputRows(rd: RapidDrawdown | null | undefined): [string, string][] {
  if (!rd) return [];
  return [
    ['Desembalse rápido', RD_METHOD_LABELS[rd.method] ?? String(rd.method)],
    ['Línea piezométrica de antes', `${rd.piezometric_line_before.length} puntos`],
  ];
}

/** `true` si alguna dovela de las que traen estado trae `pore_excess` (el motor lo omite cuando vale 0). */
export const hasPoreExcess = (r: MethodReport): boolean => r.slices.some((s) => typeof s.pore_excess === 'number');

/**
 * Exceso de presión de poros por dovela (F10.8) de cada método convergido que lo trae: la presión total, el Δu de B̄ (`pore_excess`, ya incluido en la
 * presión) y la presión inicial (la diferencia). Las dovelas que no lo traen valen 0, como en el motor. Sin ninguna dovela con `pore_excess`, vacío.
 */
export function poreExcessTables(results: readonly MethodReport[], materials: readonly Pick<Material, 'id'>[], u: WaterUnits, methodLabel: Record<MethodKind, string>, f: WaterFmt): WaterTable[] {
  return results
    .filter((r) => r.status === 'converged' && hasPoreExcess(r))
    .map((r) => ({
      title: `Exceso de presión de poros por dovela (${methodLabel[r.method]})`,
      header: ['Dovela', `x centro (${u.length})`, 'Material', `u (${u.stress})`, `Δu de B̄ = pore_excess (${u.stress})`, `u inicial (${u.stress})`],
      rows: r.slices.map((s, i) => {
        const excess = s.pore_excess ?? 0;
        return [String(i + 1), f.fmt((s.x_left + s.x_right) / 2, 2), materials[s.material]?.id ?? DASH, f.fmt(s.pore_pressure, 2), f.fmt(excess, 2), f.fmt(s.pore_pressure - excess, 2)];
      }),
    }));
}
