// Mensajes legibles para los errores del motor.
//
// Contrato E6 (briefs/00_CONTRATOS.md §4.5): el `Display` de `OgsError` es "<Código>: <mensaje en español>",
// con Código ∈ {InvalidModel, NoSurface, NoValidSurface, Json}. Se clasifica por ese prefijo exacto; el resto
// del texto es el detalle que ya viene en español desde el motor.

import { EngineFatalError } from './engine';

export const FATAL_ENGINE_TEXT =
  'Fallo interno del motor de cálculo. Recargue la página para reiniciarlo; si se repite, revise la consola del navegador.';

/** Texto para la UI de cualquier fallo del motor: fatal (trap, distinto de E6) o de modelo (código E6). */
export function userMessage(error: unknown): string {
  if (error instanceof EngineFatalError) return `${FATAL_ENGINE_TEXT} Detalle: ${error.message}`;
  return humanizeEngineError(error instanceof Error ? error.message : String(error));
}

export const ENGINE_ERROR_CODES = ['InvalidModel', 'NoSurface', 'NoValidSurface', 'Json'] as const;

export type EngineErrorCode = (typeof ENGINE_ERROR_CODES)[number];

const ERROR_PATTERN = /^(InvalidModel|NoSurface|NoValidSurface|Json):\s*([\s\S]*)$/;

/** Código del error (`InvalidModel`, ...) o `null` si el texto no empieza por un código conocido. */
export function engineErrorCode(raw: string): EngineErrorCode | null {
  const match = ERROR_PATTERN.exec(raw.trim());
  return match ? (match[1] as EngineErrorCode) : null;
}

/** Consejo que acompaña al error de la grieta (E15l-16): el texto en español del código `tension_crack_not_reached`. */
export const CRACK_NOT_REACHED_HINT = 'Reduzca la profundidad de la grieta de tracción o use una superficie (o un rango de búsqueda) más profundo.';

/**
 * ¿El error de «sin superficie válida» se debe a la grieta de tracción (E15l-16)? Acepta el texto crudo del motor (con el código
 * `tension_crack_not_reached`, en la forma de superficie fija y en la de búsqueda de E15l-7) y el texto ya traducido por `humanizeEngineError`.
 */
export function isCrackNotReached(text: string): boolean {
  return text.includes('tension_crack_not_reached') || text.includes(CRACK_NOT_REACHED_HINT);
}

/** Consejo que acompaña al motivo `pore_grid_outside` (F10.4): la base de una dovela queda fuera de la grilla de presiones con la política «error». */
export const PORE_GRID_OUTSIDE_HINT =
  'Agregue puntos de la grilla en el borde, use la política «extrapolar» o elija una superficie que quede dentro de la grilla.';

/** Consejo que acompaña al motivo `rapid_drawdown_non_finite_strength` (E20j §2): una resistencia del desembalse que no es finita. */
export const RD_NON_FINITE_HINT = 'Revise la envolvente R (c_r, φ_r) de los materiales con desembalse: un c_r enorme con φ_r cerca de 90° da una resistencia que no se puede calcular.';

export type AgSurfaceReason = 'pore_grid_outside' | 'rapid_drawdown_non_finite_strength';

/**
 * El motivo del bloque AG de un error de «sin superficie válida» (F10.4, E20j §2), o `null`. Acepta el texto crudo del motor (con el código) y el ya
 * traducido por `humanizeEngineError` (que lo cambia por su consejo), como `isCrackNotReached`.
 */
export function engineSurfaceReason(text: string): AgSurfaceReason | null {
  if (text.includes('pore_grid_outside') || text.includes(PORE_GRID_OUTSIDE_HINT)) return 'pore_grid_outside';
  if (text.includes('rapid_drawdown_non_finite_strength') || text.includes(RD_NON_FINITE_HINT)) return 'rapid_drawdown_non_finite_strength';
  return null;
}

/** Quita de `detail` el código interno `code`, en sus dos formas: de prefijo (`code: `) o al final de un paréntesis (`, code`). */
function stripEngineCode(detail: string, code: string): string {
  return detail.replace(new RegExp(`${code}:\\s*`), '').replace(new RegExp(`,\\s*${code}`), '');
}

/** Texto en español para mostrar al usuario. Un texto sin código conocido se muestra como error genérico. */
export function humanizeEngineError(raw: string): string {
  const text = raw.trim();
  const match = ERROR_PATTERN.exec(text);
  if (!match) {
    return `Error del motor: ${text}`;
  }
  const code = match[1] as EngineErrorCode;
  const detail = match[2].trim();
  switch (code) {
    case 'NoSurface':
      return `Modelo incompleto: ${detail}`;
    case 'NoValidSurface': {
      // F10.4 y E20j §2: los motivos del bloque AG pierden el código interno y llevan el consejo de su control (como el de la grieta).
      if (detail.includes('pore_grid_outside')) {
        // O-pre: el código va de prefijo (superficie fija) o al final del paréntesis (búsqueda); con la grieta a la vez, los dos consejos (el orden del motor: grieta, grilla).
        const crack = detail.includes('tension_crack_not_reached');
        const withoutGrid = stripEngineCode(detail, 'pore_grid_outside');
        const plain = (crack ? stripEngineCode(withoutGrid, 'tension_crack_not_reached') : withoutGrid).replace(/[.\s]+$/, '');
        return `No hay ninguna superficie de deslizamiento válida: ${plain}. ${crack ? `${CRACK_NOT_REACHED_HINT} ` : ''}${PORE_GRID_OUTSIDE_HINT}`;
      }
      if (detail.includes('rapid_drawdown_non_finite_strength')) {
        return `No hay ninguna superficie de deslizamiento válida: ${detail.replace(/rapid_drawdown_non_finite_strength:\s*/, '').replace(/[.\s]+$/, '')}. ${RD_NON_FINITE_HINT}`;
      }
      if (!detail.includes('tension_crack_not_reached')) return `No hay ninguna superficie de deslizamiento válida: ${detail}`;
      // E15l-16: se quita el código interno (en la forma fija va de prefijo; en la de búsqueda, al final del paréntesis, E15l-7).
      const plain = stripEngineCode(detail, 'tension_crack_not_reached');
      return `No hay ninguna superficie de deslizamiento válida: ${plain}. ${CRACK_NOT_REACHED_HINT}`;
    }
    case 'InvalidModel': {
      // PUL-5 (K-03): el pilote cuyo punto queda fuera de la grilla es un InvalidModel con el código en el detalle (`...del pilote: pore_grid_outside: el punto queda...`); pierde el código y lleva el consejo de la grilla, como en NoValidSurface.
      if (detail.includes('pore_grid_outside')) {
        return `Modelo no válido: ${stripEngineCode(detail, 'pore_grid_outside').replace(/[.\s]+$/, '')}. ${PORE_GRID_OUTSIDE_HINT}`;
      }
      return `Modelo no válido: ${detail}`;
    }
    case 'Json':
      return `JSON no válido: ${detail}`;
  }
}
