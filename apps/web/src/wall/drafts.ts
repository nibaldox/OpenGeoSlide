// Borradores de la página de muros (MB-E16 punto 8): un campo cuyo texto no es un número válido no llega al documento.
// Mientras haya alguno, «Calcular», «Guardar» y los «Exportar» quedan deshabilitados, y la página dice cuál corregir.
// El registro vive en la página (WallPage) y lo alimentan los campos del formulario. Puro, sin DOM.
import { plainSub } from './plainSub';

/** Un campo con borrador inválido: su clave (ruta del campo), su rótulo y el texto escrito. */
export interface DraftIssue {
  key: string;
  label: string;
  text: string;
}

/** Registro de borradores inválidos por clave. Vacío: el documento se puede calcular, guardar y exportar. */
export type DraftMap = Readonly<Record<string, DraftIssue>>;

/**
 * Anota (`text` distinto de null) o quita (`text` null) el borrador de `key`. Devuelve el mismo registro si no cambia,
 * para que React no vuelva a pintar por nada.
 */
export function withDraft(map: DraftMap, key: string, label: string, text: string | null): DraftMap {
  if (text === null) {
    if (!(key in map)) return map;
    const next = { ...map };
    delete next[key];
    return next;
  }
  const current = map[key];
  if (current && current.label === label && current.text === text) return map;
  return { ...map, [key]: { key, label, text } };
}

/** Frase de la página que dice qué campo corregir, o `null` si no hay borradores inválidos. */
export function draftMessage(issues: readonly DraftIssue[]): string | null {
  if (issues.length === 0) return null;
  const [first, ...rest] = issues;
  const head = `«${plainSub(first.label)}» tiene «${first.text}», que no es un número válido. Corrija el campo para calcular, guardar o exportar.`;
  if (rest.length === 0) return head;
  return `${head} Hay ${rest.length} campo${rest.length === 1 ? '' : 's'} más con el mismo problema.`;
}
