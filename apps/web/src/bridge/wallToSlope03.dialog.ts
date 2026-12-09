// Lógica pura del diálogo «Revisar la estabilidad global» del muro continuo anclado 0.3 (MB3-E9 E-6): los hechos del documento que el diálogo necesita, el
// formulario de opciones (empotramiento, cortante dado o requerido, resistencia), su validación, lo que se le pasa al puente, los textos del progreso y las
// vistas del resultado y de los errores. Sin React ni motor ni WASM: se prueba en node (`wallToSlope03.dialog.test.ts`). Solo lo importan el diálogo y su
// controlador (`wallToSlope03.dialog.run.ts`), dentro del chunk diferido del diálogo; no importa nada del núcleo de la ruta de muros.
//
// Cifras visibles con coma decimal (`num`: hasta dos decimales sin ceros de relleno; `fixed`: decimales fijos). Los mensajes de `BridgeError` y de
// `ModelError` ya vienen en español y empiezan por la ruta del campo; se muestran tal cual, con «Ir al campo» cuando la ruta es del documento.

import type { BridgeAnchoredWallResult } from './anchoredWall';

/** FS objetivo por omisión del cortante requerido (E6 D-4), tal como se escribe en el campo. */
export const FS_TARGET_TEXT = '1,3';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const comma = (s: string): string => s.replace('.', ',');
/** Hasta dos decimales, sin ceros de relleno, con coma: «130,47», «150», «0». */
export const num = (n: number): string => comma(String(Number(n.toFixed(2))));
/** `d` decimales fijos, con coma: «1,30». */
export const fixed = (n: number, d = 2): string => comma(n.toFixed(d));

// ── hechos del documento ──────────────────────────────────────────────────────────────────────────────────

/** Lo que el diálogo lee del documento 0.3 para ofrecer sus opciones. */
export interface DocFacts {
  /** `wall.embedment.depth` con `method: given`; si no, 0. */
  embedment: number;
  /** `wall.shear_capacity`, kN/m, o `null`. */
  givenShear: number | null;
  /** Algún estrato tiene `undrained_strength` (habilita la resistencia no drenada). */
  hasUndrained: boolean;
  /** Nombre sin acentos ni espacios de `meta.id` para el archivo del talud (`muro` si no queda nada). */
  slug: string;
}

/** Nombre sin acentos ni espacios para un archivo: minúsculas, `a-z0-9` y guiones. */
function slugOf(text: unknown): string {
  const slug = (typeof text === 'string' ? text : '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'muro';
}

/** Los hechos del documento, o `null` si el texto no es un objeto JSON (el motor ya habría rechazado el documento). */
export function factsOf(text: string): DocFacts | null {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRec(doc)) return null;
  const wall = isRec(doc.wall) ? doc.wall : {};
  const embedment = isRec(wall.embedment) && wall.embedment.method === 'given' && isNum(wall.embedment.depth) ? wall.embedment.depth : 0;
  const ground = isRec(doc.ground) ? doc.ground : {};
  const strata = Array.isArray(ground.strata) ? ground.strata : [];
  return {
    embedment,
    givenShear: isNum(wall.shear_capacity) ? wall.shear_capacity : null,
    hasUndrained: strata.some((s) => isRec(s) && isNum(s.undrained_strength)),
    slug: slugOf(isRec(doc.meta) ? doc.meta.id : undefined),
  };
}

// ── formulario ────────────────────────────────────────────────────────────────────────────────────────────

export type ShearMode = 'given' | 'required';
export type StrengthMode = 'drained' | 'undrained';

/** Las opciones del diálogo tal como están en los campos (texto para los números). */
export interface DialogForm {
  embedment: string;
  shear: ShearMode;
  fsTarget: string;
  strength: StrengthMode;
}

export function initialForm(facts: DocFacts): DialogForm {
  return { embedment: comma(String(facts.embedment)), shear: facts.givenShear === null ? 'required' : 'given', fsTarget: FS_TARGET_TEXT, strength: 'drained' };
}

/** Un número escrito con coma o con punto; `null` si no lo es. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export type FormErrors = Partial<Record<'embedment' | 'fsTarget' | 'shear' | 'strength', string>>;

export function validateForm(form: DialogForm, facts: DocFacts): FormErrors {
  const errors: FormErrors = {};
  const embedment = parseNumber(form.embedment);
  if (embedment === null || embedment < 0) errors.embedment = 'El empotramiento debe ser un número mayor o igual que 0 m.';
  if (form.shear === 'required') {
    const target = parseNumber(form.fsTarget);
    if (target === null || target <= 0) errors.fsTarget = 'El FS objetivo debe ser un número mayor que 0.';
  } else if (facts.givenShear === null) {
    errors.shear = 'El documento no trae la capacidad de corte del muro: calcule el cortante requerido.';
  }
  if (form.strength === 'undrained' && !facts.hasUndrained) errors.strength = 'Ningún estrato tiene resistencia no drenada.';
  return errors;
}

/** Lo que se le pasa a `bridgeAnchoredWall`: el documento, las opciones del puente y, con el cortante requerido, su pedido (sin `evaluate`: lo pone el controlador). */
export interface BridgeInput {
  doc: Rec;
  options: { embedment: number; strength: StrengthMode };
  required: { fs_target: number } | null;
}

/**
 * Con «requerido» el documento va sin `wall.shear_capacity`: con una capacidad dada el puente deja en el talud esa capacidad y el cortante requerido
 * solo lo informa aparte, y aquí lo que se quiere abrir es el talud con el requerido. El formulario ya está validado.
 */
export function bridgeInput(doc: Rec, form: DialogForm, facts: DocFacts): BridgeInput {
  const options = { embedment: parseNumber(form.embedment) ?? facts.embedment, strength: form.strength };
  if (form.shear === 'given') return { doc, options, required: null };
  const { shear_capacity: _dado, ...wall } = isRec(doc.wall) ? doc.wall : ({} as Rec);
  void _dado;
  return { doc: { ...doc, wall }, options, required: { fs_target: parseNumber(form.fsTarget) ?? 1.3 } };
}

// ── progreso, resultado y errores ─────────────────────────────────────────────────────────────────────────

/** «evaluación N · fase 1/2 · F = 130,47 kN/m · FS = 1,30» (E-6). */
export function progressText(p: { evaluation: number; phase: number; shear: number; fs: number }): string {
  return `evaluación ${p.evaluation} · fase ${p.phase}/2 · F = ${num(p.shear)} kN/m · FS = ${fixed(p.fs)}`;
}

const METHOD_NAME: Record<string, string> = { bishop: 'Bishop', spencer: 'Spencer', morgenstern_price: 'Morgenstern-Price' };

export interface ResultView {
  kind: 'ok' | 'already_met' | 'unreachable' | 'given';
  /** Pares rótulo/valor de lo calculado. */
  rows: [string, string][];
  /** Los avisos del puente, antes de abrir. */
  notes: string[];
  /** «Abrir el talud» (`onOpenSlope`), o `null` si no hay talud (`unreachable`). */
  open: { text: string; fileName: string } | null;
}

/** Una nota del puente para leer: sin el código de aviso del principio («bond_in_weak_stratum: …») y con mayúscula inicial. */
const plain = (note: string): string => {
  const text = note.replace(/^[a-z]+(_[a-z]+)+: /, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function resultView(out: BridgeAnchoredWallResult, slug: string): ResultView {
  const open = out.slope === null ? null : { text: JSON.stringify(out.slope), fileName: `${slug}-estabilidad-global.ogs.json` };
  const req = out.required_shear;
  const notes = out.notes.map(plain);
  if (req === null) return { kind: 'given', rows: [['Cortante dado', `${num(out.shear!.value)} kN/m`]], notes, open };
  const rows: [string, string][] =
    req.status === 'unreachable'
      ? [['FS máximo', fixed(req.fs)]]
      : [
          ['Cortante requerido', `${num(req.shear!)} kN/m`],
          ['FS con ese cortante', fixed(req.fs)],
        ];
  rows.push(['Evaluaciones', `${req.evaluations} (fase 1: ${req.evaluations_by_phase.phase1} · fase 2: ${req.evaluations_by_phase.phase2})`]);
  rows.push(['Tiempo', `${fixed(req.seconds, 1)} s`]);
  if (req.not_converged.length > 0) rows.push(['No convergieron', req.not_converged.map((n) => METHOD_NAME[n.method] ?? n.method).join(', ')]);
  return { kind: req.status, rows, notes, open };
}

const DOC_ROOTS = new Set(['meta', 'units', 'wall', 'ground', 'anchors', 'structure', 'basal']);
const PATH_PREFIX = /^([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*): /;

/** El texto de un error del puente y la ruta del documento a la que lleva «Ir al campo» (`null` si no hay: una opción del puente o el motor). */
export function errorView(error: unknown): { message: string; path: string | null } {
  const named = error instanceof Error && (error.name === 'BridgeError' || error.name === 'ModelError');
  if (!named) return { message: `No se pudo calcular: ${error instanceof Error ? error.message : String(error)}`, path: null };
  const match = PATH_PREFIX.exec(error.message);
  const root = match?.[1]?.split(/[.[]/)[0];
  return { message: error.message, path: match && root && DOC_ROOTS.has(root) ? match[1]! : null };
}

/** El usuario canceló (`BridgeCancelledError` de `requiredShear03.ts`; por nombre, sin importar el módulo). */
export const isCancelled = (error: unknown): boolean => error instanceof Error && error.name === 'BridgeCancelledError';
