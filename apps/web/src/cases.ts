// Catálogo de ejemplos de la web: los casos de verificación publicados (verification/cases/*.json del repositorio o, si no hay ninguno, el
// ejemplo ACADS 1(a)) y, después, los ejemplos de demostración de `examples/` (07_CONTRATOS_M1.md E18h §1).
// La ruta es relativa a este archivo (src/): ../../../ es la raíz del repositorio.

import acads1a from './examples/acads1a.json';
import type { Model, VerificationCase } from './engine/types';
import { exampleLabel } from './examples/exampleTitles';

const repoCases = import.meta.glob('../../../verification/cases/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, VerificationCase>;

/**
 * Ejemplos de demostración (E18h §1): modelos `.ogs.json` de `examples/` sin valor publicado. No son casos de verificación: no están en
 * `verification/cases`, no tienen comprobaciones (`checks` vacío) y no llevan título en `exampleTitles.ts`, que nombra exactamente los casos
 * publicados. Se listan aquí uno por uno (no toda la carpeta): cada archivo entra completo en el paquete de la aplicación.
 * - `rajo_estratificado` (v0.8, F8.13): pared de rajo con macizo Hoek-Brown, estratificación Barton-Bandis y una familia Mohr-Coulomb.
 */
const demoModels = import.meta.glob('../../../examples/rajo_estratificado.ogs.json', {
  eager: true,
  import: 'default',
}) as Record<string, Model>;

const example = acads1a as unknown as VerificationCase;

export interface CaseEntry {
  key: string;
  label: string;
  caseData: VerificationCase;
}

/** Prefijo de la clave de un ejemplo de demostración (`example:<id>`); la clave de un caso publicado es la ruta de su archivo. */
export const DEMO_KEY_PREFIX = 'example:';

/**
 * Los ejemplos de demostración como entradas del catálogo: clave `example:<id>`, el rótulo de `exampleLabel(meta.id, meta.title)` (su id y
 * el título del archivo) y el modelo tal cual, sin comprobaciones. El id es el `meta.id` del modelo o, si falta, el nombre del archivo.
 */
export function loadDemoExamples(): CaseEntry[] {
  return Object.entries(demoModels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, model]) => {
      const fileId = path.replace(/^.*\//, '').replace(/\.ogs\.json$/, '');
      const id = typeof model.meta?.id === 'string' && model.meta.id !== '' ? model.meta.id : fileId;
      const title = typeof model.meta?.title === 'string' && model.meta.title !== '' ? model.meta.title : id;
      return { key: `${DEMO_KEY_PREFIX}${id}`, label: exampleLabel(id, title), caseData: { id, title, model, checks: [] } };
    });
}

/**
 * El catálogo: los casos publicados en el orden de sus archivos y, al final, los ejemplos de demostración. El primero sigue siendo un caso
 * publicado (o ACADS 1(a) si el repositorio no trae ninguno).
 */
export function loadBuiltinCases(): CaseEntry[] {
  const entries = Object.entries(repoCases)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, data]) => ({ key: path, label: exampleLabel(data.id, data.title), caseData: data }));
  const demos = loadDemoExamples();
  if (entries.length > 0) return [...entries, ...demos];
  return [{ key: `${DEMO_KEY_PREFIX}acads1a`, label: `${exampleLabel(example.id, example.title)} (ejemplo)`, caseData: example }, ...demos];
}
