// Rótulos y regiones de la herramienta de muros (MB-F0A, U-09 y U-13): un rótulo sin código del contrato (el código va en
// `title`) y el contenedor enfocable de una tabla que puede desplazarse. Solo pinta; la lógica está en methods.ts.

import { useRef, type ReactNode } from 'react';
import { splitCode } from './methods';
import { plainSub } from './plainSub';
import { useScrollable } from './scrollable';
import { capitalizeFirst } from './text';

/** Subíndices: lo que sigue a «_» (hasta el primer carácter que no es letra, cifra o coma entre ellas) va en `<sub>`. */
const SUBSCRIPT = /_([\p{L}\p{N}]+(?:,[\p{L}\p{N}]+)*)/gu;

/**
 * Texto con subíndices (MB-F0A, pendiente visual de MB-E16): `M_W` se ve como M con W debajo, y no con el guion bajo. Igual
 * que `Sym` de Results.tsx, pero para rótulos y ecuaciones enteras (`K_P,c`, `k_h,lím`).
 */
export function Sub({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(SUBSCRIPT)) {
    const at = m.index ?? 0;
    parts.push(text.slice(last, at));
    parts.push(<sub key={at}>{m[1]}</sub>);
    last = at + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts}</>;
}

/**
 * Una frase de la aplicación con símbolos (`k_v`): subíndices reales fuera de las comillas «…». Lo que va entre comillas es
 * texto del usuario (el título de un talud, un nombre de archivo) y se pinta tal cual, con sus «_» si los tiene (MB-E26.1).
 */
export function SymbolText({ text }: { text: string }) {
  const parts = text.split(/(«[^»]*»)/);
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? part : <Sub key={i} text={part} />))}
    </>
  );
}

/** Rótulo visible sin los códigos del contrato; los códigos quedan en `title` (U-13). Con subíndices. */
export function Label({ text }: { text: string }) {
  const { text: plain, codes } = splitCode(text);
  if (codes.length === 0) return <Sub text={plain} />;
  return (
    <span title={codes.join(', ')}>
      <Sub text={plain} />
    </span>
  );
}

/**
 * Contenedor de una tabla o bloque con desplazamiento propio (U-09). Solo si desborda, recibe `role=region`, `tabIndex=0` y
 * su nombre accesible (axe `scrollable-region-focusable`); una tabla angosta no suma paradas de tabulación. `name` es el
 * título de la tabla, sin códigos, y debe ser único en la página.
 */
export function ScrollRegion({ name, children }: { name: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollable = useScrollable(ref);
  return (
    <div
      ref={ref}
      className="table-scroll wall-scroll"
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? plainSub(splitCode(name).text) : undefined}
      tabIndex={scrollable ? 0 : undefined}
    >
      {children}
    </div>
  );
}

/** Un campo al que un aviso o un error puede llevar: la ruta de su campo y el paso que la contiene. */
export interface FieldLink {
  /** ¿Hay un paso del tipo que contenga esta ruta? Solo entonces se ofrece el enlace. */
  reachable: (path: string) => boolean;
  /** Lleva al campo (elige su paso y lo enfoca). */
  go: (path: string) => void;
}

/** Una ruta de campo: como texto, o como botón «Ir al campo» si `link` la alcanza (MB-P1U2, punto 4). */
export function PathLink({ path, link }: { path: string; link?: FieldLink }) {
  if (path === '') return null;
  if (!link || !link.reachable(path)) return <code>{path}</code>;
  return (
    <button type="button" className="link-button wall-path-link" aria-label={`Ir al campo ${path}`} title="Ir al campo" onClick={() => link.go(path)}>
      <code>{path}</code>
    </button>
  );
}

/** Avisos del motor (una línea por aviso, con su ruta si la tiene). Sin avisos, no pinta nada. */
export function WarningList({ items, link, label = 'Avisos' }: { items: readonly { path: string; message: string }[]; link?: FieldLink; label?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className="wall-warnings" aria-label={label}>
      {items.map((w, index) => (
        <li key={index}>
          {w.path ? (
            <>
              <PathLink path={w.path} link={link} />{' '}
            </>
          ) : null}
          <Label text={capitalizeFirst(w.message)} />
        </li>
      ))}
    </ul>
  );
}
