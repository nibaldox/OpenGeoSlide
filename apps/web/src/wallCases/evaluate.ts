// Lectura de rutas en el informe de `ogs wall` y evaluación de los checks de un caso de muro. Lógica pura, sin React ni WASM:
// el informe llega ya como objeto. Mismo criterio escrito que el talud: |calculado − publicado| / publicado ≤ tolerancia.

import type { WallCase, WallCaseCheck, WallCheckOutcome } from './types';

const TOKEN = /^([A-Za-z_][A-Za-z_0-9]*)((?:\[[^\]]*\])*)$/;
const SELECTOR = /\[([^\]]*)\]/g;

/** Parte la ruta en los puntos que están fuera de corchetes (`rows[kh=0.15].kae` son dos pasos, no tres). */
function steps(path: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < path.length; i += 1) {
    const ch = path[i];
    if (ch === '[') depth += 1;
    else if (ch === ']') depth -= 1;
    else if (ch === '.' && depth === 0) {
      out.push(path.slice(from, i));
      from = i + 1;
    }
  }
  out.push(path.slice(from));
  return out;
}

/**
 * El valor de `path` en `root`, o `undefined` si algún paso no existe. Puntos para entrar en un objeto; `[n]` elige la posición
 * n de una lista y `[clave=valor]` el elemento cuyo campo `clave`, escrito como texto, es `valor` (`seismic.rows[kh=0.15].kae`).
 */
export function readPath(root: unknown, path: string): unknown {
  let node: unknown = root;
  for (const part of steps(path)) {
    const m = TOKEN.exec(part);
    if (!m || node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[m[1] as string];
    for (const sel of (m[2] ?? '').matchAll(SELECTOR)) {
      if (!Array.isArray(node)) return undefined;
      const text = sel[1] as string;
      const eq = text.indexOf('=');
      if (eq < 0) {
        node = /^\d+$/.test(text) ? node[Number(text)] : undefined;
      } else {
        const key = text.slice(0, eq);
        const value = text.slice(eq + 1);
        node = node.find((item) => item !== null && typeof item === 'object' && String((item as Record<string, unknown>)[key]) === value);
      }
    }
    if (node === undefined) return undefined;
  }
  return node;
}

/** Criterio de la comprobación: pasa si |calculado − publicado| / |publicado| ≤ tolerancia. */
export function evaluateCheck(check: WallCaseCheck, report: unknown): WallCheckOutcome {
  const value = readPath(report, check.path);
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { check, calculated: null, diffRel: null, ok: false, message: `El informe no trae un número en «${check.path}».` };
  }
  const diffRel = (value - check.published) / Math.abs(check.published);
  return { check, calculated: value, diffRel, ok: Math.abs(diffRel) <= check.tolerance };
}

export function evaluateCase(wallCase: WallCase, report: unknown): WallCheckOutcome[] {
  return wallCase.checks.map((c) => evaluateCheck(c, report));
}
