// El documento nuevo de «Archivo ▸ Nuevo ▸ Muro ▸ Muro continuo anclado» (MB3-E9 E-2): lo mínimo con forma, para que el formulario pida los datos.
// Nada de valores técnicos inventados: un valor solo puede ser el por omisión del contrato o del esquema (`embedment` «none», `water` «none»), o lo que el
// contrato fija (el techo del primer estrato es 0). Lo obligatorio que no tiene omisión (la construcción, la altura, el tipo de elemento de anclaje…) queda sin
// escribir y sale en `missingFields`. El título y el id van como los de los otros tipos (`form02.ts`, `NEW_DOC_ID`).

import type { Doc } from '../../form';

export function skeleton03(): Doc {
  return {
    format: 'opengeoslide-wall',
    version: '0.3',
    units: 'SI',
    meta: { id: 'muro-nuevo', title: 'Muro continuo anclado' },
    wall: { type: 'anchored_wall', embedment: { method: 'none' } },
    ground: { strata: [{ top_depth: 0 }], water: 'none' },
    anchors: { rows: [{}], tendon: {}, bond: {} },
  };
}
