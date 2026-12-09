// Lógica pura de las vistas del muro (MB-P1U2): el FS mínimo, el caso que sigue la figura, los datos del HUD por tipo y el
// texto del chip de estado. Sin DOM: lo que pintan los componentes sale de aquí y se prueba en Node. Ningún número se
// recalcula: todo sale del informe del motor.

import { formatNumber, fsText, NO_VALUE, REASON_TEXT } from '../format';
import { CASE_LABEL, slidingText } from '../results02';
import { stepOfPath } from '../state';
import {
  reportKind,
  type WallAnyReport,
  type WallCaseId,
  type WallEarthThrustReport,
  type WallKind,
  type WallReport,
  type WallRetainingCase,
  type WallRetainingReport,
  type WallSheetPileReport,
} from '../types';

/** Título del tipo en el HUD y en el chip. */
export const KIND_HUD_TITLE: Readonly<Record<WallKind, string>> = {
  soldier_pile_lagging: 'Muro berlinés',
  cantilever_retaining: 'Muro en voladizo',
  earth_thrust: 'Empuje sísmico',
  cantilever_sheet_pile: 'Tablestaca en voladizo',
  anchored_wall: 'Muro continuo anclado',
};

/** Línea neutral cuando el documento no fija un FS requerido (nunca un veredicto verde). */
export const NO_CRITERION_TEXT = 'Sin criterio de aceptación en el documento.';
/** Nota del empuje sísmico: el barrido no da un FS. */
export const SEISMIC_NOT_FS_TEXT = 'El sismo da el empuje ΔP_AE, no un FS.';
/** Aviso del HUD cuando el resultado es de una versión anterior del documento. */
export const STALE_NOTE_TEXT = 'Desactualizado: el documento cambió desde el último cálculo. Pulse «Calcular».';
/** Nota de un error de cálculo que es de una versión anterior del documento (MB3-E15 E15-2). */
export const STALE_ERROR_TEXT = 'Desactualizado: este error es de una versión anterior del documento. Pulse «Calcular».';

export interface FsExtreme {
  value: number;
  caseId: WallCaseId;
}

export interface RetainingExtremes {
  /** Menor FS al deslizamiento con pasivo entre los casos que tienen contacto; `null` si ninguno. */
  sliding: FsExtreme | null;
  /** Menor FS al volcamiento entre los casos; `null` si ninguno es numérico. */
  overturning: FsExtreme | null;
}

/** Los FS mínimos de los casos, cada uno con su caso (el primero, si hay empate). */
export function retainingExtremes(cases: readonly WallRetainingCase[]): RetainingExtremes {
  let sliding: FsExtreme | null = null;
  let overturning: FsExtreme | null = null;
  for (const c of cases) {
    if (c.fs_sliding !== null && Number.isFinite(c.fs_sliding) && (sliding === null || c.fs_sliding < sliding.value)) {
      sliding = { value: c.fs_sliding, caseId: c.id };
    }
    if (Number.isFinite(c.fs_overturning) && (overturning === null || c.fs_overturning < overturning.value)) {
      overturning = { value: c.fs_overturning, caseId: c.id };
    }
  }
  return { sliding, overturning };
}

/** El FS mínimo del muro: el menor de los dos extremos, con su caso y su tipo. `null` si no hay ningún FS numérico. */
export function governingFs(extremes: RetainingExtremes): (FsExtreme & { kind: 'sliding' | 'overturning' }) | null {
  const picks: (FsExtreme & { kind: 'sliding' | 'overturning' })[] = [];
  if (extremes.sliding) picks.push({ ...extremes.sliding, kind: 'sliding' });
  if (extremes.overturning) picks.push({ ...extremes.overturning, kind: 'overturning' });
  if (picks.length === 0) return null;
  return picks.reduce((best, p) => (p.value < best.value ? p : best));
}

/** Columnas de FS que el PDF y Resultados marcan «(mín.)». */
export type FsColumn = 'sliding' | 'sliding_without_passive' | 'overturning';

/**
 * MB-E31.10: el menor de todas las columnas «(mín.)» —deslizamiento con pasivo, deslizamiento sin pasivo y volcamiento— con su caso y
 * su columna. Es lo que dice el chip; el HUD y la figura siguen `governingFs`. En un empate gana el primero de esa lista.
 */
export function lowestFs(cases: readonly WallRetainingCase[]): (FsExtreme & { kind: FsColumn }) | null {
  let best: (FsExtreme & { kind: FsColumn }) | null = governingFs(retainingExtremes(cases));
  for (const c of cases) {
    if (Number.isFinite(c.fs_sliding_without_passive) && (best === null || c.fs_sliding_without_passive < best.value)) {
      best = { value: c.fs_sliding_without_passive, caseId: c.id, kind: 'sliding_without_passive' };
    }
  }
  return best;
}

/**
 * MB-E32.11: el mínimo del chip si es el deslizamiento sin pasivo (menor que los dos extremos que el HUD ya muestra); `null` si el
 * mínimo del chip es el deslizamiento con pasivo o el volcamiento (empate incluido), que el HUD ya lleva.
 */
export function noPassiveMinimum(cases: readonly WallRetainingCase[]): (FsExtreme & { kind: FsColumn }) | null {
  const low = lowestFs(cases);
  return low !== null && low.kind === 'sliding_without_passive' ? low : null;
}

/**
 * El caso que dibuja la figura y que describe el HUD cuando hay una elección: el elegido en la tabla. Sin elección (`null`),
 * el del FS mínimo global (`lowestFs`, el del chip: MB-E33.7, R-C-05; no el del deslizamiento con pasivo, que puede estar en otro caso);
 * y si no hay FS numérico, el caso por omisión del informe.
 */
export function caseFor(report: WallRetainingReport, selected: string | null): WallRetainingCase | null {
  const cases = report.stability.cases;
  const chosen = selected === null ? undefined : cases.find((c) => c.id === selected);
  if (chosen !== undefined) return chosen;
  const id = lowestFs(cases)?.caseId ?? report.stability.default_case;
  return cases.find((c) => c.id === id) ?? cases[0] ?? null;
}

/** ¿Lleva el campo `path` a un paso del tipo? Solo entonces se ofrece «Ir al campo». */
export function reachable(kind: WallKind | null, path: string): boolean {
  return kind !== null && path !== '' && stepOfPath(kind, path) !== null;
}

// ── HUD ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface HudLine {
  label: string;
  value: string;
  detail: string | null;
}

export interface WallHud {
  /** «Muro en voladizo», «Muro berlinés»… */
  title: string;
  /**
   * Una línea con lo esencial, para el HUD compacto (bajo 1200 px y en el berlinés): «FS desliz. 1,380 · volc. 2,584 ·
   * Rankine · 1 aviso». Sale del mismo informe que las líneas.
   */
  compact: string;
  /** Las mismas partes de la línea compacta, con su prioridad (`optional`: se oculta en tarjetas estrechas). */
  compactParts: CompactPart[];
  lines: HudLine[];
  /** Veredicto neutral (nunca verde), o `null` si el tipo no tiene uno. */
  verdict: string | null;
  /** Notas bajo las líneas. */
  notes: string[];
  /** Número de avisos del motor. */
  warnings: number;
}

/**
 * Datos del HUD de un informe. Voladizo: FS mínimos con su caso, o los del caso elegido (`selected`). Berlinés: factibilidad,
 * separación, carga de diseño y pila. Tablestaca: ficha y momento máximo. Empuje sísmico: ΔP_AE y empuje estático.
 */
export function hudOf(report: WallAnyReport, selected: string | null): WallHud | null {
  const body = hudBody(report, selected);
  if (body === null) return null;
  const compactParts = hudCompactParts(report, selected, body.warnings);
  return { ...body, compact: compactParts.map((p) => p.text).join(' · '), compactParts };
}

type HudBody = Omit<WallHud, 'compact' | 'compactParts'>;

/** Trozo de la línea compacta del HUD. Las opcionales se ocultan en tarjetas estrechas (CSS): la línea no pasa de una. */
export interface CompactPart {
  text: string;
  optional: boolean;
}

/** Partes de la línea compacta del HUD (MB-P1U2): lo esencial primero; el caso, el número de avisos y las cifras
 * secundarias son opcionales (en tarjetas estrechas, el botón las muestra al desplegar). */
function hudCompactParts(report: WallAnyReport, selected: string | null, warnings: number): CompactPart[] {
  const kind = reportKind(report);
  const avisos: CompactPart | null = warnings === 0 ? null : { text: warnings === 1 ? '1 aviso' : `${warnings} avisos`, optional: true };
  const parts = (list: (CompactPart | null)[]): CompactPart[] => list.filter((p): p is CompactPart => p !== null);
  if (kind === 'cantilever_retaining') {
    const r = report as WallRetainingReport;
    const chosen = selected === null ? undefined : r.stability.cases.find((c) => c.id === selected);
    if (chosen !== undefined) {
      return parts([
        { text: `FS desliz. ${slidingText(chosen.fs_sliding)}`, optional: false },
        { text: `volc. ${fsText(chosen.fs_overturning)}`, optional: false },
        { text: CASE_LABEL[chosen.id], optional: true },
        avisos,
      ]);
    }
    const ex = { ...retainingExtremes(r.stability.cases), noPassive: noPassiveMinimum(r.stability.cases) };
    const lowest = lowestFs(r.stability.cases);
    return parts([
      ex.noPassive ? { text: `FS mín. ${fsText(ex.noPassive.value)} sin pasivo`, optional: false } : null,
      { text: `FS desliz. ${ex.sliding ? fsText(ex.sliding.value) : NO_VALUE}`, optional: false },
      { text: `volc. ${ex.overturning ? fsText(ex.overturning.value) : NO_VALUE}`, optional: false },
      // MB-E33.7: el rótulo es el del caso del mínimo global (el del chip), no el del deslizamiento con pasivo.
      (lowest ?? ex.sliding) ? { text: CASE_LABEL[(lowest ?? ex.sliding!).caseId], optional: true } : null,
      avisos,
    ]);
  }
  if (kind === 'soldier_pile_lagging') {
    const d = (report as WallReport).design;
    return parts([
      { text: d.feasible ? 'Factible' : 'No factible', optional: false },
      { text: `s ${formatNumber(d.spacing, 2)} m`, optional: false },
      { text: `θ ${formatNumber(d.inclination, 1)}°`, optional: true },
      { text: `${d.piles} pilas`, optional: true },
      { text: `${d.anchors} anclajes`, optional: true },
      avisos,
    ]);
  }
  if (kind === 'cantilever_sheet_pile') {
    const b = (report as WallSheetPileReport).sheet_pile;
    return parts([
      { text: `ficha ${formatNumber(b.embedment_adopted, 2)} m`, optional: false },
      { text: `M_máx ${formatNumber(b.max_moment, 1)} kN·m/m`, optional: false },
      avisos,
    ]);
  }
  const s = (report as WallEarthThrustReport).seismic;
  const mononobe = s.methods.includes('mononobe_okabe');
  const solved = s.rows.filter((row) => (mononobe ? row.status === 'ok' && row.delta_pae !== null : true));
  const row = solved[solved.length - 1] ?? null;
  const dp = row === null ? null : mononobe ? row.delta_pae : row.delta_pae_seed_whitman;
  return parts([
    { text: `ΔP_AE ${dp === null ? 'sin solución' : `${formatNumber(dp, 2)} kN/m`}`, optional: false },
    { text: `P_A ${formatNumber(s.static_thrust, 2)} kN/m`, optional: true },
    avisos,
  ]);
}

function hudBody(report: WallAnyReport, selected: string | null): HudBody | null {
  const kind = reportKind(report);
  if (kind === null) return null;
  const title = KIND_HUD_TITLE[kind];
  const warnings = report.warnings.length;

  if (kind === 'cantilever_retaining') {
    const r = report as WallRetainingReport;
    const cases = r.stability.cases;
    const notes = r.seismic ? [SEISMIC_NOT_FS_TEXT] : [];
    const chosen = selected === null ? undefined : cases.find((c) => c.id === selected);
    if (chosen !== undefined) {
      return {
        title,
        lines: [
          { label: 'FS al deslizamiento', value: slidingText(chosen.fs_sliding), detail: `Caso: ${CASE_LABEL[chosen.id]} · sin pasivo ${fsText(chosen.fs_sliding_without_passive)}` },
          { label: 'FS al volcamiento', value: fsText(chosen.fs_overturning), detail: `Caso: ${CASE_LABEL[chosen.id]}` },
        ],
        verdict: NO_CRITERION_TEXT,
        notes,
        warnings,
      };
    }
    const extremes = retainingExtremes(cases);
    const noPassive = noPassiveMinimum(cases);
    return {
      title,
      lines: [
        // MB-E32.11: el mínimo del chip (MB-E31.10) cuando es el deslizamiento sin pasivo, que las dos líneas de abajo no muestran.
        ...(noPassive
          ? [{ label: 'FS al deslizamiento sin pasivo (mínimo)', value: fsText(noPassive.value), detail: `Caso: ${CASE_LABEL[noPassive.caseId]} · es el FS mínimo del muro, el del chip` }]
          : []),
        {
          label: 'FS al deslizamiento (mínimo)',
          value: extremes.sliding ? fsText(extremes.sliding.value) : NO_VALUE,
          detail: extremes.sliding ? `Caso: ${CASE_LABEL[extremes.sliding.caseId]}` : 'sin contacto en la base en ningún caso',
        },
        {
          label: 'FS al volcamiento (mínimo)',
          value: extremes.overturning ? fsText(extremes.overturning.value) : NO_VALUE,
          detail: extremes.overturning ? `Caso: ${CASE_LABEL[extremes.overturning.caseId]}` : null,
        },
      ],
      verdict: NO_CRITERION_TEXT,
      notes,
      warnings,
    };
  }

  if (kind === 'soldier_pile_lagging') {
    const r = report as WallReport;
    const d = r.design;
    const reasons = d.reasons.map((code) => REASON_TEXT[code] ?? code).join('; ');
    const optimum = r.optimization?.optimum ?? null;
    let note = 'El documento no trae barrido de alternativas.';
    if (r.optimization) {
      note = optimum
        ? `Óptimo del barrido: s ${formatNumber(optimum.spacing, 2)} m, θ ${formatNumber(optimum.inclination, 1)}°.`
        : 'Ninguna alternativa del barrido es viable.';
    }
    return {
      title,
      lines: [
        { label: 'Factibilidad', value: d.feasible ? 'Factible' : 'No factible', detail: d.feasible ? null : reasons },
        {
          label: 'Separación y θ',
          value: `s ${formatNumber(d.spacing, 2)} m · θ ${formatNumber(d.inclination, 1)}°`,
          detail: `${d.piles} pilas · ${d.anchors} anclajes`,
        },
        {
          label: 'Carga de diseño por anclaje',
          value: `${formatNumber(d.design_load[0], 1)} kN · ${formatNumber(d.design_load[1], 1)} kN`,
          detail: 'fila 1 · fila 2',
        },
        {
          label: 'Pila',
          value: d.profile ?? NO_VALUE,
          detail: `Empotramiento adoptado ${formatNumber(d.embedment_adopted, 2)} m · FS ${fsText(d.embedment_fs)}`,
        },
      ],
      verdict: d.feasible ? 'Factible según el motor.' : 'No factible según el motor.',
      notes: [note],
      warnings,
    };
  }

  if (kind === 'cantilever_sheet_pile') {
    const b = (report as WallSheetPileReport).sheet_pile;
    return {
      title,
      lines: [
        { label: 'Ficha adoptada', value: `${formatNumber(b.embedment_adopted, 2)} m`, detail: `largo total ${formatNumber(b.total_length, 2)} m` },
        {
          label: 'Momento máximo',
          value: `${formatNumber(b.max_moment, 1)} kN·m/m`,
          detail: `a ${formatNumber(b.max_moment_depth, 2)} m del coronamiento`,
        },
      ],
      verdict: NO_CRITERION_TEXT,
      notes: [],
      warnings,
    };
  }

  // Empuje sísmico: el mayor k_h con solución (el barrido va de menor a mayor k_h).
  const s = (report as WallEarthThrustReport).seismic;
  const mononobe = s.methods.includes('mononobe_okabe');
  const solved = s.rows.filter((row) => (mononobe ? row.status === 'ok' && row.delta_pae !== null : true));
  const row = solved[solved.length - 1] ?? null;
  const dp = row === null ? null : mononobe ? row.delta_pae : row.delta_pae_seed_whitman;
  return {
    title,
    lines: [
      {
        label: mononobe ? 'ΔP_AE (Mononobe-Okabe)' : 'ΔP_AE (Seed y Whitman)',
        value: dp === null ? 'sin solución' : `${formatNumber(dp, 2)} kN/m`,
        detail: row === null ? 'sin fila con solución en el barrido' : `con k_h = ${formatNumber(row.kh, 3)}, el mayor del barrido`,
      },
      { label: 'Empuje estático P_A', value: `${formatNumber(s.static_thrust, 2)} kN/m`, detail: 'sin k_v' },
    ],
    verdict: null,
    notes: ['El barrido sísmico informa empujes (ΔP_AE) y momentos, no un factor de seguridad sísmico.'],
    warnings,
  };
}
