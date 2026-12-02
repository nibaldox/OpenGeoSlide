// El origen del muro viaja en el borrador (MB-E31.3): misma clave, sin cambiar el formato `.ogs.json` ni lo que se guardaba antes.
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../editor/types';
import { DRAFT_KEY, createDraftAutosaver, createMemoryStorage, loadDraft, saveDraft } from './draft';

const doc: ModelDoc = {
  format: 'opengeoslide',
  version: '0.2',
  meta: { id: 'x', title: 't' },
  materials: [{ id: 's', name: 'S', model: 'mohr_coulomb', unit_weight: 20, cohesion: 3, friction_angle: 20 }],
  regions: [{ material: 's', polygon: [[0, 0], [10, 0], [10, 5]] }],
  analysis: { methods: ['bishop'] },
};
const origin = { origin: { regions: '[]', rigid: [], foot: [0, 0], anchors: [] }, signature: 's', changed: false };

describe('borrador con el origen del muro', () => {
  it('lo guarda en la misma clave y lo devuelve tal cual; sin origen, el borrador es el de siempre', () => {
    const s = createMemoryStorage();
    expect(saveDraft(s, doc, null, new Date('2026-11-25T12:00:00Z'), { wallOrigin: origin }).ok).toBe(true);
    const raw = JSON.parse(s.getItem(DRAFT_KEY) as string) as Record<string, unknown>;
    expect(Object.keys(raw)).toEqual(['schema', 'savedAt', 'fileName', 'doc', 'wallOrigin']);
    expect(raw.schema).toBe(1);
    expect(loadDraft(s).draft?.wallOrigin).toEqual(origin);
    saveDraft(s, doc, null, new Date(), {});
    expect(Object.keys(JSON.parse(s.getItem(DRAFT_KEY) as string))).toEqual(['schema', 'savedAt', 'fileName', 'doc']);
    expect(loadDraft(s).draft?.wallOrigin).toBeUndefined();
    saveDraft(s, doc, null, new Date(), { wallOrigin: null });
    expect(Object.keys(JSON.parse(s.getItem(DRAFT_KEY) as string))).toEqual(['schema', 'savedAt', 'fileName', 'doc']);
  });

  it('el autoguardado lee el origen al escribir, no al programar (cambia sin que cambie el documento)', () => {
    const s = createMemoryStorage();
    let current: unknown = { ...origin, changed: false };
    const timers: (() => void)[] = [];
    const saver = createDraftAutosaver({ storage: s, setTimer: (fn) => timers.push(fn), clearTimer: () => undefined, extra: () => ({ wallOrigin: current }) });
    saver.schedule(doc, null);
    current = { ...origin, changed: true };
    timers[0]!();
    expect((loadDraft(s).draft?.wallOrigin as { changed: boolean }).changed).toBe(true);
  });
});
