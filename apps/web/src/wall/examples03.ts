// Los textos de los seis ejemplos publicados de la 0.3 (MB3-E9 E-7). Un solo módulo que `examples.ts` pide con `import()` al elegir uno: ni la ruta de
// muros ni el editor de taludes lo cargan antes (el núcleo solo lleva los títulos). Son copias byte a byte de `crates/ogs-wall/tests/data/mb3e_*.ogw.json`.

import caltrans from './examples/mb3e_caltrans_ejemplo_10_2.ogw.json?raw';
import das103 from './examples/mb3e_das_ejemplo_10_3.ogw.json?raw';
import das95 from './examples/mb3e_das_ejemplo_9_5.ogw.json?raw';
import fhwa from './examples/mb3e_fhwa_ejemplo_1.ogw.json?raw';
import nysdot from './examples/mb3e_nysdot_gdp11.ogw.json?raw';
import uss from './examples/mb3e_uss_p116.ogw.json?raw';

export default {
  mb3e_fhwa_ejemplo_1: fhwa,
  mb3e_das_ejemplo_9_5: das95,
  mb3e_nysdot_gdp11: nysdot,
  mb3e_das_ejemplo_10_3: das103,
  mb3e_uss_p116: uss,
  mb3e_caltrans_ejemplo_10_2: caltrans,
} as Record<string, string>;
