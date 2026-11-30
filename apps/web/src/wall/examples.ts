// Ejemplos del diseño de muros (formato .ogw.json). Son copias byte a byte de crates/ogs-wall/tests/data (lo comprueba
// examples.test.ts). La interfaz ofrece los de la Parte 1 (formato 0.1); los de la Parte 2 (formato 0.2) quedan listos
// para cuando el motor web lea ese formato.

import fhwaText from './examples/fhwa_ejemplo_1.ogw.json?raw';
import sinteticoText from './examples/sintetico_s1.ogw.json?raw';
import kramerText from './examples/kramer_ejemplo_11_1.ogw.json?raw';
import dasText from './examples/das_tablestaca.ogw.json?raw';
import craigText from './examples/craig_ejemplo_6_4.ogw.json?raw';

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

/** Parte 1: muro berlinés con dos filas de anclajes (formato 0.1). Es lo que la interfaz ofrece hoy. */
export const WALL_EXAMPLES: readonly WallExample[] = [
  {
    file: 'fhwa_ejemplo_1',
    title: 'FHWA, ejemplo de diseño 1 (apéndice A)',
    source: 'FHWA-IF-99-015, Ground Anchors and Anchored Systems (1999), apéndice A.',
    text: fhwaText,
  },
  {
    file: 'sintetico_s1',
    title: 'Caso sintético S1 (datos inventados)',
    source: 'Caso sintético para las pruebas del repositorio; no es un caso publicado.',
    text: sinteticoText,
  },
];

/** Parte 2: muro en voladizo y tablestaca (formato 0.2). No se listan en la interfaz hasta que el motor lo lea. */
export const WALL_EXAMPLES_V02: readonly WallExample[] = [
  {
    file: 'kramer_ejemplo_11_1',
    title: 'Kramer (1996), ejemplo 11.1',
    source: 'Kramer, S. L. (1996). Geotechnical Earthquake Engineering, ejemplo 11.1.',
    text: kramerText,
  },
  {
    file: 'das_tablestaca',
    title: 'Das, tablestaca en voladizo en suelo granular',
    source: 'Das, B. M., Principles of Foundation Engineering, tablestaca en voladizo en suelo granular.',
    text: dasText,
  },
  {
    file: 'craig_ejemplo_6_4',
    title: 'Craig, Soil Mechanics, ejemplo 6.4 (a)',
    source: 'Craig, R. F., Soil Mechanics, 7.ª ed., ejemplo 6.4 (a).',
    text: craigText,
  },
];
