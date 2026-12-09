// Edición de las listas del documento 0.3 (estratos, filas, perfiles del catálogo): agregar, quitar y mover, siempre con al menos un elemento (E9 E-3).
// Puro, sin DOM. Cada operación devuelve un documento nuevo; el formulario lo entrega con `onReplace`.
//
// Mover intercambia los elementos y deja cada profundidad en su lugar (`top_depth` de un estrato, `depth` de una fila: `positionKey`): las profundidades del
// documento siguen en orden creciente y lo que se mueve es el material o los ajustes de la fila. Quitar el primer estrato deja al siguiente empezando en 0
// (el contrato lo fija). Un elemento nuevo es `{}`: sus obligatorios salen en «Faltan N datos», sin valores inventados.

import type { Doc } from '../../form';
import { segments03 } from './steps03';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

function setIn(node: unknown, segs: string[], value: unknown): unknown {
  const [head, ...rest] = segs;
  if (head === undefined) return value;
  if (Array.isArray(node) || (node === undefined && /^\d+$/.test(head))) {
    const list = Array.isArray(node) ? [...node] : [];
    list[Number(head)] = setIn(list[Number(head)], rest, value);
    return list;
  }
  const copy: Obj = isObj(node) ? { ...node } : {};
  if (rest.length === 0 && value === undefined) delete copy[head];
  else copy[head] = setIn(copy[head], rest, value);
  return copy;
}

/** Copia del documento con `path` = `value` (`undefined` quita el campo; si no existe, devuelve el mismo documento). Los objetos intermedios que falten se crean. */
export function setAt03(doc: Doc, path: string, value: unknown): Doc {
  if (value === undefined && !hasPath(doc, path)) return doc;
  return setIn(doc, segments03(path), value) as Doc;
}

function hasPath(doc: unknown, path: string): boolean {
  let node: unknown = doc;
  for (const seg of segments03(path)) {
    if (node === null || typeof node !== 'object' || !(seg in (node as object))) return false;
    node = (node as Record<string, unknown>)[seg];
  }
  return true;
}

/** La lista en `listPath` (vacía si no es una lista). */
export function listOf03(doc: unknown, listPath: string): unknown[] {
  let node: unknown = doc;
  for (const seg of segments03(listPath)) node = node !== null && typeof node === 'object' ? (node as Record<string, unknown>)[seg] : undefined;
  return Array.isArray(node) ? node : [];
}

/** Agrega un elemento vacío al final. */
export function addItem03(doc: Doc, listPath: string): Doc {
  return setAt03(doc, listPath, [...listOf03(doc, listPath), {}]);
}

/** Quita el elemento `index` (con uno solo, no hace nada). Con `anchorKey` (`top_depth`), si era el primero, el siguiente toma 0 en ese campo. */
export function removeItem03(doc: Doc, listPath: string, index: number, anchorKey?: string): Doc {
  const list = listOf03(doc, listPath);
  if (list.length <= 1 || index < 0 || index >= list.length) return doc;
  const next = list.filter((_, i) => i !== index);
  if (index === 0 && anchorKey !== undefined && isObj(next[0])) next[0] = { ...next[0], [anchorKey]: 0 };
  return setAt03(doc, listPath, next);
}

/** Mueve el elemento `index` una posición (`delta` −1 sube, +1 baja), con cada `positionKey` en su lugar. Fuera de la lista, devuelve el mismo documento. */
export function moveItem03(doc: Doc, listPath: string, index: number, delta: -1 | 1, positionKey?: string): Doc {
  const list = listOf03(doc, listPath);
  const to = index + delta;
  if (index < 0 || to < 0 || index >= list.length || to >= list.length) return doc;
  const next = [...list];
  [next[index], next[to]] = [list[to], list[index]];
  if (positionKey !== undefined) {
    for (const i of [index, to]) {
      const [own, original] = [next[i], list[i]];
      if (!isObj(own)) continue;
      const copy = { ...own };
      const position = isObj(original) ? original[positionKey] : undefined;
      if (position === undefined) delete copy[positionKey];
      else copy[positionKey] = position;
      next[i] = copy;
    }
  }
  return setAt03(doc, listPath, next);
}

/** Una operación sobre una lista, para llevar la identidad de sus elementos. */
export type ListOp03 = { kind: 'add' } | { kind: 'remove'; index: number } | { kind: 'move'; index: number; delta: -1 | 1 };

/** Las identidades de los elementos después de la operación: cada identidad sigue a su elemento (agregar suma una, quitar la retira, mover las intercambia). */
export function idsAfter03(ids: readonly string[], op: ListOp03, make: () => string): string[] {
  if (op.kind === 'add') return [...ids, make()];
  if (op.kind === 'remove') return ids.length <= 1 ? [...ids] : ids.filter((_, i) => i !== op.index);
  const to = op.index + op.delta;
  if (to < 0 || to >= ids.length || op.index < 0 || op.index >= ids.length) return [...ids];
  const next = [...ids];
  [next[op.index], next[to]] = [ids[to] as string, ids[op.index] as string];
  return next;
}
