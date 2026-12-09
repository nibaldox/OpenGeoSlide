// T1 · editor del muro continuo anclado (MB3-E9 E-2, E-3 y E-4). Reúne los miembros de `AnchoredEditor` (`../module.ts` documenta cada uno).
// No importa valores del núcleo salvo los que justifica la medida (cada módulo de `wall/` que este chunk comparte con el núcleo cuesta pegamento
// en la ruta de muros; ver «Peso» en `../module.ts`).

import type { AnchoredEditor } from '../module';
import { Form03 } from './Form03';
import { missingFields03 } from './missing03';
import { skeleton03 } from './skeleton03';
import { stepStates03 } from './summaries03';
import { STEPS03, stepOfPath03 } from './steps03';
import { validateLocal03 } from './validate03';

export const editor: AnchoredEditor = {
  skeleton: skeleton03,
  steps: STEPS03,
  stepOfPath: stepOfPath03,
  validate: validateLocal03,
  missingFields: missingFields03,
  stepStates: stepStates03,
  Form: Form03,
};
