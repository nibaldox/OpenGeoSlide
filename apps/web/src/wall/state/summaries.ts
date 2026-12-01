// Textos de una línea del estado de cada paso del documento de muro (MB-E18, punto 3): como mucho 40 caracteres, nunca
// vacíos, con coma decimal, punto de miles y unidades. Puro: sin DOM. Cada función recibe un documento que ya tiene los
// datos del paso (si le faltan, lo dice `stepStates`, no aquí).

import { getAt, type Doc } from '../form';
import { MINUS } from '../text';
import { coulombCohesionOf, effectiveSheet, frictionModeOf, kvOf, passiveDepthOf, theoryOn } from '../form02';

/** Longitud máxima de un resumen (MB-E18). */
export const SUMMARY_MAX_CHARS = 40;
const ELLIPSIS = '…';

const formats = new Map<string, Intl.NumberFormat>();

/**
 * Número con coma decimal, entre `min` y `max` decimales; el agrupado de miles va con punto (1.000). El «es» de `Intl` no
 * agrupa las cifras de cuatro dígitos, así que el agrupado se pone aparte (como `num` de `shellModel.ts`). Un negativo lleva el
 * signo menos tipográfico (U+2212), no el guion (MB-E26.5).
 */
export function num(value: number, max = 2, min = 0): string {
  const key = `${min}:${max}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.NumberFormat('es', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: false });
    formats.set(key, f);
  }
  const text = f.format(Object.is(value, -0) ? 0 : value);
  return text.replace(/^(-?)(\d+)/, (_, sign: string, int: string) => `${sign === '' ? '' : MINUS}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`);
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isObj = (x: unknown): x is Doc => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Número de un campo, o «—» si no es un número (el resumen nunca queda vacío). */
export function numAt(doc: Doc, path: string, max = 2): string {
  const x = getAt(doc, path);
  return isNum(x) ? num(x, max) : '—';
}

function plural(n: number, one: string, many: string): string {
  return `${num(n, 0)} ${n === 1 ? one : many}`;
}

/** «Falta 1 dato» o «Faltan N datos»: el texto del resumen de un paso y del chip (MB-E23.1). */
export function missingText(n: number): string {
  return n === 1 ? 'Falta 1 dato' : `Faltan ${num(n, 0)} datos`;
}

/** Recorta en el último espacio, o en el carácter si no hay ninguno razonable, y añade «…». */
function clip(text: string, max = SUMMARY_MAX_CHARS): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const space = head.lastIndexOf(' ');
  const cut = space >= Math.floor(max / 2) ? head.slice(0, space) : head;
  return `${cut.replace(/[\s,;:·/]+$/, '')}${ELLIPSIS}`;
}

/** La primera forma (de la más completa a la más corta) que cabe; si ninguna cabe, la última, recortada. */
export function fit(...forms: string[]): string {
  return forms.find((f) => f.length <= SUMMARY_MAX_CHARS) ?? clip(forms[forms.length - 1] ?? '—');
}

/** Un resumen de una línea que nunca sale vacío ni de 40 caracteres. */
export function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat === '' ? '—' : clip(flat);
}

// ── Muro berlinés anclado (Parte 1) ─────────────────────────────────────────────────────────────────────────

/** Terreno: φ′ del estrato retenido y del que está bajo el fondo; la sobrecarga si el documento la trae. */
export function summaryBerlinesTerreno(doc: Doc): string {
  const phi = `φ′ ${numAt(doc, 'ground.retained.friction_angle')}° / ${numAt(doc, 'ground.below_subgrade.friction_angle')}°`;
  const q = getAt(doc, 'ground.surcharge');
  return isNum(q) ? fit(`${phi} · q ${num(q)} kPa`, phi) : phi;
}

/** Muro y documento: altura de la excavación, diámetro de la perforación y longitud del muro. */
export function summaryBerlinesMuro(doc: Doc): string {
  return `H ${numAt(doc, 'wall.height')} m · b ${numAt(doc, 'wall.shaft_diameter')} m · L ${numAt(doc, 'wall.length')} m`;
}

/** Anclajes: filas, inclinación y separación. */
export function summaryBerlinesAnclajes(doc: Doc): string {
  const rows = getAt(doc, 'anchors.rows');
  const n = Array.isArray(rows) ? rows.length : 0;
  return `${plural(n, 'fila', 'filas')} · θ ${numAt(doc, 'anchors.inclination')}° · s ${numAt(doc, 'anchors.spacing')} m`;
}

/** Pilas: catálogo (integrado o propio) y límite elástico del acero. */
export function summaryBerlinesPilas(doc: Doc): string {
  const catalog = getAt(doc, 'pile.catalog');
  const name = Array.isArray(catalog) ? `Propio (${plural(catalog.length, 'perfil', 'perfiles')})` : 'Integrado';
  return fit(`${name} · f_y ${numAt(doc, 'pile.steel_yield')} MPa`, name);
}

/** Optimización: barrido de separación e inclinación. */
export function summaryBerlinesOptimizacion(doc: Doc): string {
  const spacing = `s ${rangeAt(doc, 'optimization.spacing')} m`;
  const inclination = `θ ${rangeAt(doc, 'optimization.inclination')}°`;
  return fit(`${spacing} · ${inclination}`, spacing);
}

/** «desde–hasta» de una grilla de `optimization` o de `seismic.kh`, con coma decimal. */
function rangeAt(doc: Doc, path: string): string {
  return `${numAt(doc, `${path}.from`)}–${numAt(doc, `${path}.to`)}`;
}

// ── Muro en voladizo (Parte 2, versión 0.2) ─────────────────────────────────────────────────────────────────

/** Geometría: altura del vástago, base B = puntera + vástago + talón, y si hay llave. */
export function summaryVoladizoGeometria(doc: Doc): string {
  const toe = getAt(doc, 'wall.base.toe');
  const stem = getAt(doc, 'wall.stem.thickness');
  const heel = getAt(doc, 'wall.base.heel');
  const base = isNum(toe) && isNum(stem) && isNum(heel) ? num(toe + stem + heel) : '—';
  const head = `vástago ${numAt(doc, 'wall.stem.height')} m · B ${base} m`;
  return isObj(getAt(doc, 'wall.key')) ? fit(`${head} · con llave`, head) : head;
}

/** Relleno y cimentación: φ′ del relleno y de la cimentación, y el recubrimiento delante del muro. */
export function summaryVoladizoRelleno(doc: Doc): string {
  const phi = `φ′ ${numAt(doc, 'ground.backfill.friction_angle')}° / ${numAt(doc, 'ground.foundation.friction_angle')}°`;
  // «D_f» no existe en el formulario de muros: si «recubrimiento» no cabe, queda la forma abreviada «recubrim.».
  const cover = numAt(doc, 'ground.front_cover');
  return fit(`${phi} · recubrimiento ${cover} m`, `${phi} · recubrim. ${cover} m`, phi);
}

/** Agua y sobrecarga: la sobrecarga uniforme (el nivel freático de este tipo es siempre «none»). */
export function summaryVoladizoAgua(doc: Doc): string {
  return `Sobrecarga q ${numAt(doc, 'ground.surcharge')} kPa`;
}

/** Interfaz y pasivo: la razón o el ángulo de roce del muro y la profundidad efectiva del pasivo. */
export function summaryVoladizoInterfaz(doc: Doc): string {
  const angle = frictionModeOf(doc, 'wall') === 'angle';
  const friction = angle ? `δ_a ${numAt(doc, 'interface.wall_friction')}°` : `δ_a/φ′ ${numAt(doc, 'interface.wall_friction_ratio')}`;
  const depth = passiveDepthOf(doc).value;
  const passive = isNum(depth) ? `D_p ${num(depth)} m` : 'D_p —';
  return fit(`${friction} · ${passive}`, friction);
}

/** Sismo (muro en voladizo o empuje sísmico): k_h (grilla o lista), k_v y cuántos métodos. */
export function summarySismo(doc: Doc): string {
  const kh = getAt(doc, 'seismic.kh');
  let khText: string;
  if (Array.isArray(kh)) {
    const values = kh.filter(isNum);
    khText = values.length > 3 ? `${num(values.length, 0)} valores de k_h` : `k_h ${values.map((v) => num(v, 3)).join('; ')}`;
  } else {
    khText = `k_h ${numAt(doc, 'seismic.kh.from', 3)}–${numAt(doc, 'seismic.kh.to', 3)}`;
  }
  const kv = `k_v ${num(kvOf(doc), 3)}`;
  const methods = getAt(doc, 'seismic.methods');
  const n = Array.isArray(methods) ? methods.length : 0;
  return fit(`${khText} · ${kv} · ${plural(n, 'método', 'métodos')}`, `${khText} · ${kv}`, khText);
}

/** Teorías de empuje, y la variante de cohesión de Coulomb si es la de cuña sin adhesión. */
export function summaryVoladizoTeorias(doc: Doc): string {
  const names = [theoryOn(doc, 'rankine') ? 'Rankine' : null, theoryOn(doc, 'coulomb') ? 'Coulomb' : null].filter(
    (n): n is string => n !== null,
  );
  const list = names.join(' y ');
  const variant = theoryOn(doc, 'coulomb') && coulombCohesionOf(doc) === 'wedge_without_adhesion' ? ' · cuña sin adhesión' : '';
  return fit(`${list}${variant}`, list);
}

// ── Tablestaca en voladizo (Parte 2) ────────────────────────────────────────────────────────────────────────

/** Muro: altura retenida sobre la excavación. */
export function summaryTablestacaMuro(doc: Doc): string {
  return `Altura retenida ${numAt(doc, 'wall.retained_height')} m`;
}

/** Suelo: γ sobre el nivel del agua (y γ_sat si hay agua), y φ′. */
export function summaryTablestacaSuelo(doc: Doc): string {
  const gamma = numAt(doc, 'ground.soil.unit_weight');
  const phi = numAt(doc, 'ground.soil.friction_angle');
  const sat = getAt(doc, 'ground.soil.unit_weight_sat');
  const base = `γ ${gamma} kN/m³ · φ′ ${phi}°`;
  return isNum(sat) ? fit(`γ ${gamma} / γ_sat ${num(sat)} kN/m³ · φ′ ${phi}°`, base) : base;
}

/** Agua con nivel: profundidad bajo el coronamiento y γ_w (el efectivo, si no se escribe). */
export function summaryTablestacaAgua(doc: Doc): string {
  return `Nivel a ${numAt(doc, 'ground.water.depth')} m · γ_w ${num(effectiveSheet(doc).waterUnitWeight)} kN/m³`;
}

/**
 * Diseño: FS_p (al menos un decimal) y el aumento de la ficha: «ficha sin aumento», o «ficha + 20 %» con el aumento en
 * porcentaje. Los valores son los efectivos (si no se escriben, FS_p 1 y sin aumento).
 */
export function summaryTablestacaDiseno(doc: Doc): string {
  const sheet = effectiveSheet(doc);
  const fs = `FS_p ${num(sheet.fs, 2, 1)}`;
  const increase = sheet.increase > 0 ? `ficha + ${num(sheet.increase * 100)} %` : 'ficha sin aumento';
  return fit(`${fs} · ${increase}`, fs);
}

// ── Empuje sísmico (Parte 2) ────────────────────────────────────────────────────────────────────────────────

/** Muro y documento: altura del muro vertical. */
export function summaryEmpujeMuro(doc: Doc): string {
  return `H ${numAt(doc, 'wall.height')} m`;
}

/** Terreno: γ y φ′ del relleno. */
export function summaryEmpujeTerreno(doc: Doc): string {
  return `γ ${numAt(doc, 'ground.backfill.unit_weight')} kN/m³ · φ′ ${numAt(doc, 'ground.backfill.friction_angle')}°`;
}

/** Interfaz: roce muro–relleno δ, con φ′ del relleno si cabe. */
export function summaryEmpujeInterfaz(doc: Doc): string {
  const delta = `δ ${numAt(doc, 'interface.wall_friction')}°`;
  return fit(`${delta} · φ′ ${numAt(doc, 'ground.backfill.friction_angle')}°`, delta);
}
