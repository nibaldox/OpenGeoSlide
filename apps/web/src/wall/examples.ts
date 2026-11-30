// Ejemplos del diseño de muros (formato .ogw.json). Son copias byte a byte de crates/ogs-wall/tests/data (lo comprueba
// examples.test.ts). Se agrupan por tipo de muro, como el selector de la página: la Parte 1 (muro berlinés, versión 0.1)
// y los tres tipos de la Parte 2 (versión 0.2).

import craigText from './examples/craig_ejemplo_6_4.ogw.json?raw';
import dasText from './examples/das_tablestaca.ogw.json?raw';
import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import kramerText from './examples/kramer_ejemplo_11_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';
import s2Text from './examples/sintetico_s2_muro.ogw.json?raw';
import s3Text from './examples/sintetico_s3_tablestaca.ogw.json?raw';

export interface WallExample {
  /** Nombre del archivo en crates/ogs-wall/tests/data (sin el sufijo .ogw.json). */
  file: string;
  /** Título para la lista de ejemplos. */
  title: string;
  /** Fuente técnica del caso. */
  source: string;
  /** Texto del documento .ogw.json. */
  text: string;
}

export interface WallExampleGroup {
  /** Encabezado del grupo en el selector. */
  label: string;
  examples: readonly WallExample[];
}

const SYNTHETIC_SOURCE = 'Caso sintético para las pruebas del repositorio; no es un caso publicado.';

/** Grupos del selector: los de la Parte 1 (formato 0.1) y los de la Parte 2 (formato 0.2), en este orden. */
export const WALL_EXAMPLE_GROUPS: readonly WallExampleGroup[] = [
  {
    label: 'Muro berlinés anclado',
    examples: [
      {
        file: 'fhwa_ejemplo_1',
        title: 'FHWA, ejemplo de diseño 1 (apéndice A)',
        source: 'FHWA-IF-99-015, Ground Anchors and Anchored Systems (1999), apéndice A.',
        text: fhwaText,
      },
      {
        file: 'sintetico_s1',
        title: 'Caso sintético S1 (datos inventados)',
        source: SYNTHETIC_SOURCE,
        text: sinteticoText,
      },
    ],
  },
  {
    label: 'Muro en voladizo',
    examples: [
      {
        file: 'craig_ejemplo_6_4',
        title: 'Craig, Soil Mechanics, ejemplo 6.4 (a)',
        source: 'Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a).',
        text: craigText,
      },
      {
        file: 'sintetico_s2_muro',
        title: 'Caso sintético S2 (datos inventados)',
        source: SYNTHETIC_SOURCE,
        text: s2Text,
      },
    ],
  },
  {
    label: 'Empuje sísmico',
    examples: [
      {
        file: 'kramer_ejemplo_11_1',
        title: 'Kramer (1996), ejemplo 11.1',
        source: 'Kramer, S. L. (1996). Geotechnical Earthquake Engineering, ejemplo 11.1.',
        text: kramerText,
      },
    ],
  },
  {
    label: 'Tablestaca en voladizo',
    examples: [
      {
        file: 'das_tablestaca',
        title: 'Das, tablestaca en voladizo en suelo granular',
        source: 'Das, B. M., Principles of Foundation Engineering, tablestaca en voladizo en suelo granular.',
        text: dasText,
      },
      {
        file: 'sintetico_s3_tablestaca',
        title: 'Caso sintético S3 (datos inventados), con agua',
        source: SYNTHETIC_SOURCE,
        text: s3Text,
      },
    ],
  },
];

/** Todos los ejemplos, en el orden de los grupos. */
export const WALL_EXAMPLES: readonly WallExample[] = WALL_EXAMPLE_GROUPS.flatMap((group) => group.examples);
