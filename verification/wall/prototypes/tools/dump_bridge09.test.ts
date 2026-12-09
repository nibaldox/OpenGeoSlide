// Vuelca el talud 0.9 que arma el puente actual (`apps/web/src/bridge/wallToSlope.ts`) para un muro 0.1 y su informe.
// Es la fuente del fixture `data/bridge09_fhwa1_un_estrato.ogs.json`, que usa la prueba de neutralidad de
// `test_mb3_bridge_proto.py`. No es una prueba del repositorio: se corre a mano con las rutas por variables de entorno.
//
//   BRIDGE_SRC=<repo>/apps/web/src/bridge/wallToSlope  WALL_DOC=<muro 0.1.json>  WALL_REPORT=<ogs wall.json>  OUT=<talud 0.9.json> \
//   <repo>/apps/web/node_modules/.bin/vitest run --config <vitest.config.ts con include = este archivo> --root <directorio con node_modules>
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('vuelca el talud 0.9 del puente', async () => {
  const { wallToSlope } = await import(process.env.BRIDGE_SRC!);
  const doc = JSON.parse(readFileSync(process.env.WALL_DOC!, 'utf8'));
  const report = JSON.parse(readFileSync(process.env.WALL_REPORT!, 'utf8'));
  const result = wallToSlope(doc, report);
  expect(result.blockers, JSON.stringify(result.rows.filter((r: { status: string }) => r.status === 'block'))).toBe(0);
  writeFileSync(process.env.OUT!, JSON.stringify(result.seed.model, null, 1) + '\n');
});
