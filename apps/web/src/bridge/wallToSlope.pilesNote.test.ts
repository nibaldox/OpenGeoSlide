// MB-E37.8 (R-S-05, R-T-01 y R-T-02): las cifras de las pilas. `PILES_NOTE` y la fila de `docs/limitaciones.md` dicen lo que midió X-34 con las mallas y los muros, sin «conservador» ni
// «lado seguro» (cuatro muros no lo prueban).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PILES_NOTE } from './wallToSlope';

const MEASURED =
  'En cuatro muros en arena, contar las pilas como pilotes pasivos (presión de Ito y Matsui) subió el FS menos de un 0,3 % con su eje en la cara de la franja y de un 3 a un 6,5 % con el eje en el centro (hasta un 9,8 % con la malla de búsqueda que crea el puente), y no hay un caso publicado que lo valide.';
const MESH = 'Esa malla sobrestimó el FS con la pila al centro de un 2 a un 4,5 % en FHWA y d4, y menos de un 1,5 % en m8 y S1.';
const flat = (text: string): string => text.replace(/\s+/g, ' ');
const limitaciones = flat(readFileSync(new URL('../../../../docs/limitaciones.md', import.meta.url), 'utf8'));

describe('MB-E37.8 · PILES_NOTE', () => {
  it('lleva el texto exacto del contrato', () => {
    expect(PILES_NOTE).toContain(MEASURED);
  });

  it('no conserva las cifras ni la frase de antes', () => {
    expect(PILES_NOTE).not.toContain('entre un 0,1 % y un 6 %');
    expect(PILES_NOTE).not.toContain('En los muros medidos');
    expect(PILES_NOTE).not.toContain('según dónde se ubique su eje');
  });

  it('no dice «conservador» ni «lado seguro»', () => {
    expect(PILES_NOTE).not.toMatch(/conservador|lado seguro/i);
  });
});

describe('MB-E37.8 · docs/limitaciones.md', () => {
  it('la fila de las pilas dice lo mismo que PILES_NOTE, con el detalle de la malla en los dos muros donde la diferencia fue mayor', () => {
    expect(limitaciones).toContain(MEASURED);
    expect(limitaciones).toContain(MESH);
  });

  it('ya no dice «entre un 0,1 % y un 6 %» ni «de un 3 a un 6 %» ni «varía de un 2 a un 4 %» sin la malla', () => {
    expect(limitaciones).not.toContain('un 0,1 % con el eje en la cara y de un 3 a un 6 % con el eje en el centro');
    expect(limitaciones).not.toContain('Ese FS varía de un 2 a un 4 % según la malla de búsqueda');
  });
});

describe('MB-E37.4 · la garantía de docs/limitaciones.md', () => {
  it('lleva el texto del contrato sobre un archivo editado a mano', () => {
    expect(limitaciones).toContain(
      'Un archivo editado a mano decide el modo: si quita el rol de todos los materiales, vuelve al criterio heredado; si agrega el rol a otro material, solo los materiales con rol son el muro y los demás se calculan como suelo, aunque tengan las propiedades o el id y el nombre del muro heredado.',
    );
  });
});
