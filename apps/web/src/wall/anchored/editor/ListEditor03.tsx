// Lista editable de elementos del documento 0.3 (estratos, filas de anclajes, perfiles del catálogo): al menos uno, agregar al final, quitar y mover arriba o abajo,
// todo con botones (teclado). Cada elemento lleva una identidad estable (la `key` de React): al quitar o mover, los campos siguen a su elemento con el texto que
// llevan escrito, y sus borradores cambian de ruta con ellos (`drafts03.ts` cuida el orden de las altas y las limpiezas). El foco no se pierde: después de mover queda
// en el mismo botón (o en el otro, si aquél ya no puede actuar), después de quitar o agregar, en el título del elemento.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Doc } from '../../form';
import { fieldId, type FormContext } from '../../formFields';
import { Sub } from '../../labels';
import { createDraftRegistry03, type DraftRegistry03 } from './drafts03';
import { addItem03, idsAfter03, listOf03, moveItem03, removeItem03, type ListOp03 } from './lists03';

export interface ListEditorProps {
  ctx: FormContext;
  listPath: string;
  /** Nombre de la lista para el lector de pantalla («Estratos»). */
  label: string;
  /** Sustantivo en singular y minúsculas con su artículo («el estrato», «la fila»), y el botón «Agregar…». */
  noun: { name: string; article: 'el' | 'la'; add: string };
  itemTitle: (doc: Doc, index: number) => string;
  /** Campo de posición que se queda en su lugar al mover, y el que toma 0 al quitar el primero. */
  positionKey?: string;
  /** Con `true`, quitar el primero deja al siguiente empezando en 0 en `positionKey`. */
  firstStartsAtZero?: boolean;
  onReplace: (doc: Doc, key?: string) => void;
  renderItem: (index: number, ctx: FormContext) => ReactNode;
}

type Part = 'title' | 'up' | 'down' | 'remove' | 'add';

/** Identidades estables de los elementos: una por elemento, que sigue al elemento al quitar o mover; si el documento cambia de largo por otra vía (deshacer), se ajusta. */
function useItemIds(length: number): { ids: string[]; set: (ids: string[]) => void; make: () => string } {
  const ids = useRef<string[]>([]);
  const counter = useRef(0);
  const make = (): string => `i${counter.current++}`;
  if (ids.current.length < length) ids.current = [...ids.current, ...Array.from({ length: length - ids.current.length }, make)];
  else if (ids.current.length > length) ids.current = ids.current.slice(0, length);
  return { ids: ids.current, set: (next) => void (ids.current = next), make };
}

export function ListEditor03({ ctx, listPath, label, noun, itemTitle, positionKey, firstStartsAtZero, onReplace, renderItem }: ListEditorProps) {
  const items = listOf03(ctx.doc, listPath);
  const { ids, set, make } = useItemIds(items.length);
  const base = listPath.replace(/[^a-zA-Z0-9]+/g, '-');
  const domId = (id: string, part: Part): string => `wl-${base}-${id}-${part}`;
  const pending = useRef<{ id: string; part: Part } | null>(null);
  const [announce, setAnnounce] = useState('');

  // El registro de borradores de esta lista: lo que anuncian los campos pasa a la página con la ruta de cada uno.
  const latest = useRef(ctx.onDraft);
  latest.current = ctx.onDraft;
  const registry = useRef<DraftRegistry03 | null>(null);
  registry.current ??= createDraftRegistry03((key, text, value) => latest.current?.(key, text, value));
  const bound = useRef(new Map<string, (key: string, label: string, text: string | null) => void>());
  const onDraftOf = (id: string): ((key: string, label: string, text: string | null) => void) => {
    let fn = bound.current.get(id);
    if (!fn) {
      fn = (key, text, value) => registry.current?.report(id, key, text, value);
      bound.current.set(id, fn);
    }
    return fn;
  };

  // El foco, después de pintar.
  useEffect(() => {
    const target = pending.current;
    pending.current = null;
    if (target && typeof document !== 'undefined') document.getElementById(domId(target.id, target.part))?.focus();
  });

  function apply(next: Doc, op: ListOp03, focus: { id: string; part: Part } | null, message: string): void {
    const after = idsAfter03(ids, op, make);
    set(after);
    pending.current = op.kind === 'add' ? { id: after[after.length - 1] as string, part: 'title' } : focus;
    setAnnounce(message);
    onReplace(next, listPath);
  }
  const last = items.length - 1;
  const name = (i: number): string => `${noun.article} ${noun.name} ${i + 1}`;

  return (
    <div className="wall-list03 wall-span">
      <ol className="wall-list03-items" aria-label={label}>
        {items.map((_, i) => {
          const id = ids[i] as string;
          const titleId = domId(id, 'title');
          return (
            <li key={id} className="wall-item03" id={fieldId(`${listPath}[${i}]`)} tabIndex={-1}>
              <div role="group" aria-labelledby={titleId}>
                <div className="wall-item03-head">
                  <h4 id={titleId} className="wall-subhead" tabIndex={-1}>
                    <Sub text={itemTitle(ctx.doc, i)} />
                  </h4>
                  <div className="wall-actions">
                    <button
                      type="button"
                      id={domId(id, 'up')}
                      className="gs-btn"
                      disabled={i === 0}
                      aria-label={`Subir ${name(i)}`}
                      onClick={() => apply(moveItem03(ctx.doc, listPath, i, -1, positionKey), { kind: 'move', index: i, delta: -1 }, { id, part: i - 1 === 0 ? 'down' : 'up' }, `${noun.name[0]?.toUpperCase()}${noun.name.slice(1)} ${i + 1} subió a la posición ${i}.`)}
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      id={domId(id, 'down')}
                      className="gs-btn"
                      disabled={i === last}
                      aria-label={`Bajar ${name(i)}`}
                      onClick={() => apply(moveItem03(ctx.doc, listPath, i, 1, positionKey), { kind: 'move', index: i, delta: 1 }, { id, part: i + 1 === last ? 'up' : 'down' }, `${noun.name[0]?.toUpperCase()}${noun.name.slice(1)} ${i + 1} bajó a la posición ${i + 2}.`)}
                    >
                      Bajar
                    </button>
                    <button
                      type="button"
                      id={domId(id, 'remove')}
                      className="gs-btn"
                      disabled={items.length <= 1}
                      aria-label={`Quitar ${name(i)}`}
                      onClick={() => {
                        registry.current?.drop(id);
                        bound.current.delete(id);
                        const nextId = ids[i + 1] ?? ids[i - 1];
                        apply(removeItem03(ctx.doc, listPath, i, firstStartsAtZero ? positionKey : undefined), { kind: 'remove', index: i }, nextId ? { id: nextId, part: 'title' } : null, `${noun.name[0]?.toUpperCase()}${noun.name.slice(1)} ${i + 1} quitado.`);
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                </div>
                <div className="wall-grid">{renderItem(i, { ...ctx, onDraft: onDraftOf(id) })}</div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="wall-actions">
        <button
          type="button"
          id={`wl-${base}-add`}
          className="gs-btn"
          onClick={() => apply(addItem03(ctx.doc, listPath), { kind: 'add' }, null, `${noun.name[0]?.toUpperCase()}${noun.name.slice(1)} ${items.length + 1} agregado.`)}
        >
          {noun.add}
        </button>
      </div>
      <p className="visually-hidden" role="status">
        {announce}
      </p>
    </div>
  );
}
