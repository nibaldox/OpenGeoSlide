// Ejemplos del diseño de muros (formato .ogw.json). Son copias byte a byte de crates/ogs-wall/tests/data (lo comprueba
// examples.test.ts). Se agrupan por tipo de muro, como el selector de la página: la Parte 1 (muro berlinés, versión 0.1)
// los tres tipos de la Parte 2 (versión 0.2) y el muro continuo anclado (0.3, sus seis ejemplos se cargan diferidos: `load()`, ver `examples03.ts`).

import craigText from './examples/craig_ejemplo_6_4.ogw.json?raw';
import dasText from './examples/das_tablestaca.ogw.json?raw';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import kramerText from './examples/kramer_ejemplo_11_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';
import s2Text from './examples/sintetico_s2_muro.ogw.json?raw';
import s3Text from './examples/sintetico_s3_tablestaca.ogw.json?raw';

interface WallExampleBase {
  /** Nombre del archivo en crates/ogs-wall/tests/data (sin el sufijo .ogw.json). */
  file: string;
  /** Título para la lista de ejemplos. */
  title: string;
}

/** Un ejemplo de la 0.1 o la 0.2: el texto del documento va en el núcleo (importado con `?raw`). */
export interface WallExampleText extends WallExampleBase {
  /** Fuente técnica del caso. */
  source: string;
  /** Texto del documento .ogw.json. */
  text: string;
  load?: undefined;
}

/** Un ejemplo de la 0.3: solo el título va en el núcleo; el texto llega con `load()` (la fuente y su página, en `meta.notes` del documento). */
export interface WallExampleLazy extends WallExampleBase {
  load: () => Promise<string>;
  text?: undefined;
  source?: undefined;
}

export type WallExample = WallExampleText | WallExampleLazy;

export interface WallExampleGroup {
  /** Encabezado del grupo en el selector. */
  label: string;
  examples: readonly WallExample[];
}

/** Un ejemplo de la 0.3: solo el título va en el núcleo; el texto llega del módulo diferido (`examples03.ts`) al elegirlo. */
const lazy03 = (name: string, title: string, file = `mb3e_${name}`): WallExampleLazy => ({ file, title, load: () => import('./examples03').then((m) => m.default[file] as string) });

const SYNTHETIC_SOURCE = 'Caso sintético para las pruebas del repositorio; no es un caso publicado.';

const fhwa: WallExampleText = {
  file: 'fhwa_ejemplo_1',
  title: 'FHWA, ejemplo de diseño 1 (apéndice A)',
  source: 'FHWA-IF-99-015, Ground Anchors and Anchored Systems (1999), apéndice A.',
  text: fhwaText,
};
const s1: WallExampleText = { file: 'sintetico_s1', title: 'Caso sintético S1 (datos inventados)', source: SYNTHETIC_SOURCE, text: sinteticoText };
const craig: WallExampleText = {
  file: 'craig_ejemplo_6_4',
  title: 'Craig, Soil Mechanics, ejemplo 6.4 (a)',
  source: 'Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a).',
  text: craigText,
};
const s2: WallExampleText = { file: 'sintetico_s2_muro', title: 'Caso sintético S2 (datos inventados)', source: SYNTHETIC_SOURCE, text: s2Text };
const kramer: WallExampleText = {
  file: 'kramer_ejemplo_11_1',
  title: 'Kramer (1996), ejemplo 11.1',
  source: 'Kramer, S. L. (1996). Geotechnical Earthquake Engineering, ejemplo 11.1.',
  text: kramerText,
};
const das: WallExampleText = {
  file: 'das_tablestaca',
  title: 'Das, tablestaca en voladizo en suelo granular',
  source: 'Das, B. M., Principles of Foundation Engineering, tablestaca en voladizo en suelo granular.',
  text: dasText,
};
const s3: WallExampleText = { file: 'sintetico_s3_tablestaca', title: 'Caso sintético S3 (datos inventados), con agua', source: SYNTHETIC_SOURCE, text: s3Text };

/** Grupos del selector: los de la Parte 1 (formato 0.1) y los de la Parte 2 (formato 0.2), en este orden, y al final los de la 0.3 (diferidos). */
export const WALL_EXAMPLE_GROUPS: readonly WallExampleGroup[] = [
  { label: 'Muro berlinés anclado', examples: [fhwa, s1] },
  { label: 'Muro en voladizo', examples: [craig, s2] },
  { label: 'Empuje sísmico', examples: [kramer] },
  { label: 'Tablestaca en voladizo', examples: [das, s3] },
  // MB3-E9 E-7: los seis casos publicados de la 0.3 (`mb3e_*.ogw.json`), diferidos para no pesar en el núcleo ni en el editor de taludes.
  {
    label: 'Muro continuo anclado',
    examples: [
      lazy03('fhwa_ejemplo_1', 'FHWA ej. 1'),
      lazy03('das_ejemplo_9_5', 'Das ej. 9.5'),
      lazy03('nysdot_gdp11', 'NYSDOT ap. F'),
      lazy03('das_ejemplo_10_3', 'Das ej. 10.3'),
      lazy03('uss_p116', 'USS p. 116'),
      lazy03('caltrans_ejemplo_10_2', 'Caltrans 10-2'),
    ],
  },
];

/** Los ejemplos de la 0.1 y la 0.2, con su texto, en el orden de los grupos (los de la 0.3 se piden con `load()`). */
export const WALL_EXAMPLES: readonly WallExampleText[] = [fhwa, s1, craig, s2, kramer, das, s3];

/** El ejemplo (de cualquier grupo) cuyo archivo es `file`, o `undefined`. */
export const wallExampleByFile = (file: string): WallExample | undefined => WALL_EXAMPLE_GROUPS.flatMap((group) => group.examples).find((e) => e.file === file);

/**
 * El camino que abre un ejemplo (WallApp y EditorApp): el texto, que para uno de la 0.3 llega del módulo diferido, o `null` si no llegó, con un error
 * legible por `fail`. Los de la 0.1 y la 0.2 entregan su texto sin esperar a la red. Cada llamador muestra su estado de espera mientras la promesa vive.
 */
export const openWallExample = (example: WallExample, fail: (message: string) => void): Promise<string | null> =>
  Promise.resolve(example.load ? example.load() : example.text).catch(() => (fail(`No se pudo cargar «${example.title}». Revise la conexión.`), null));
