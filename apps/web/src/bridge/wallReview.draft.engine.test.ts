// El origen del muro sobrevive al borrador sin parecer «descartado» (MB-E31.3, B-03): la copia canónica del documento que guarda el borrador
// (`canonicalDoc` y `openOgsJson`) conserva la firma del talud que crea el puente, con los cuatro tipos de muro (anclajes, sismo y agua incluidos).
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, loadDraft, saveDraft } from '../io/draft';
import { WALL_EXAMPLES } from '../wall/examples';
import { loadRealWallModule, wallWasmBuilt } from '../wall/realWasm';
import { parseWallState, startWallState, wallChanged } from './wallReview';
import { wallToSlope } from './wallToSlope';

describe.skipIf(!wallWasmBuilt)('el borrador conserva el origen del muro', () => {
  for (const file of ['fhwa_ejemplo_1', 'craig_ejemplo_6_4', 'sintetico_s2_muro', 'das_tablestaca']) {
    it(`${file}: tras guardar y recuperar el borrador, el origen sigue vigente; con una edición de las regiones, descartado`, async () => {
      const wall = (await loadRealWallModule())!;
      const example = WALL_EXAMPLES.find((e) => e.file === file)!;
      const seed = wallToSlope(JSON.parse(example.text), JSON.parse(wall.wall_design_json(example.text))).seed!;
      const state = startWallState(seed.origin, seed.model);
      const storage = createMemoryStorage();
      expect(saveDraft(storage, seed.model, null, new Date(), { wallOrigin: state }).ok).toBe(true);
      const draft = loadDraft(storage).draft!;
      const back = parseWallState(draft.wallOrigin)!;
      expect(back).toEqual(state);
      expect(wallChanged(back, draft.doc)).toBe(false);
      const edited = { ...draft.doc, regions: draft.doc.regions.map((r, i) => (i === 0 ? { ...r, polygon: r.polygon.map(([x, y]) => [x, y + 0.5] as [number, number]) } : r)) };
      expect(wallChanged(back, edited)).toBe(true);
    });
  }
});
