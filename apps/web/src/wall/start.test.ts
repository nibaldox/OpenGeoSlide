import { describe, expect, it } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { KIND_TITLES } from './form02';
import { bridgeNoticeText, freshNotice, newDocumentText, wallStart } from './start';
import { missingFields } from './state/steps';
import { getAt } from './form';
import { wallKind } from './types';

const craig = WALL_EXAMPLES.find((e) => e.file === 'craig_ejemplo_6_4')!;

describe('wallStart (MB-E20.3)', () => {
  it('sin initial, arranca con el ejemplo por omisión (como hasta ahora)', () => {
    const start = wallStart(undefined);
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.fileName).toBeNull();
    expect(start.saved).toBe(true);
    expect(start.notice).toBeNull();
    expect(wallKind(start.doc)).toBe('soldier_pile_lagging');
  });

  it('un .ogw.json abierto arranca con su documento, saved, su nombre y su aviso', () => {
    const start = wallStart({ text: craig.text, fileName: 'mi-muro.ogw.json' });
    expect(wallKind(start.doc)).toBe('cantilever_retaining');
    expect(start.saved).toBe(true);
    expect(start.fileName).toBe('mi-muro.ogw.json');
    expect(start.example).toBe('');
    expect(start.notice).toBe('Documento abierto: mi-muro.ogw.json.');
  });

  it('un texto que es un ejemplo publicado (sin nombre) muestra ese ejemplo en el selector', () => {
    const start = wallStart({ text: craig.text, fileName: null });
    expect(start.example).toBe('craig_ejemplo_6_4');
    expect(start.fileName).toBeNull();
    expect(start.notice).toBeNull();
  });

  it('el mismo texto abierto como archivo no es un ejemplo: el selector queda en «nuevo o editado»', () => {
    expect(wallStart({ text: craig.text, fileName: 'craig.ogw.json' }).example).toBe('');
  });

  it('un documento nuevo del tipo pedido no tiene nombre, no está guardado y lo dice', () => {
    const start = wallStart({ newKind: 'cantilever_sheet_pile' });
    expect(wallKind(start.doc)).toBe('cantilever_sheet_pile');
    expect(start.saved).toBe(false);
    expect(start.fileName).toBeNull();
    expect(start.example).toBe('');
    expect(start.notice).toBe(`Documento nuevo de tipo «${KIND_TITLES.cantilever_sheet_pile}». Complete los 4 datos que faltan o abra un ejemplo desde «Archivo».`);
  });

  it('un documento nuevo nace con meta propia del tipo, sin el identificador del ejemplo (MB-E23.3)', () => {
    for (const kind of ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as const) {
      expect(wallStart({ newKind: kind }).doc.meta).toEqual({ id: 'muro-nuevo', title: KIND_TITLES[kind] });
    }
  });

  it('el aviso de un documento nuevo dice el tipo y los datos que faltan, con «el dato» si es uno (MB-E23.5)', () => {
    expect(newDocumentText('cantilever_retaining', 16)).toBe(
      'Documento nuevo de tipo «Muro en voladizo». Complete los 16 datos que faltan o abra un ejemplo desde «Archivo».',
    );
    expect(newDocumentText('cantilever_sheet_pile', 1)).toBe(
      'Documento nuevo de tipo «Tablestaca en voladizo». Complete el dato que falta o abra un ejemplo desde «Archivo».',
    );
  });

  it('un texto que no es de muro no se abre: arranca con el ejemplo y dice por qué', () => {
    const start = wallStart({ text: '{"format":"opengeoslide","meta":{"id":"V047a"}}', fileName: 'acads.ogs.json' });
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.saved).toBe(true);
    expect(start.notice).toBe('«acads.ogs.json» es un talud (formato «opengeoslide»): ábralo en el editor de taludes.');
  });

  it('un JSON inválido arranca con el ejemplo y dice que no se abrió', () => {
    const start = wallStart({ text: '{', fileName: null });
    expect(start.example).toBe(WALL_EXAMPLES[0].file);
    expect(start.notice).toMatch(/^No se pudo abrir el documento: el texto no es un JSON válido: /);
  });
});

describe('wallStart desde un talud (MB-E24.4)', () => {
  const seed = (kind: 'cantilever_retaining' | 'earth_thrust' | 'cantilever_sheet_pile' | 'soldier_pile_lagging', patches: { path: string; value: unknown }[], over = {}) => ({
    fromSlope: { kind, patches, slopeTitle: 'ACADS 1(a)', copied: patches.length, kvConverted: false, ...over },
  });

  it('el documento es el esqueleto del tipo con los datos mapeados, id «muro-nuevo» y el título del talud', () => {
    const start = wallStart(
      seed('soldier_pile_lagging', [
        { path: 'wall.height', value: 6 },
        { path: 'ground.retained.unit_weight', value: 18 },
        { path: 'ground.retained.friction_angle', value: 32 },
        { path: 'ground.retained.cohesion', value: 0 },
      ]),
    );
    expect(wallKind(start.doc)).toBe('soldier_pile_lagging');
    expect(start.doc.meta).toEqual({ id: 'muro-nuevo', title: 'Muro desde «ACADS 1(a)»' });
    expect(getAt(start.doc, 'wall.height')).toBe(6);
    expect(getAt(start.doc, 'ground.retained.friction_angle')).toBe(32);
    expect(getAt(start.doc, 'ground.below_subgrade.unit_weight')).toBeUndefined();
    expect(start.saved).toBe(false);
    expect(start.fileName).toBeNull();
    expect(start.example).toBe('');
  });

  it('el agua de la tablestaca reemplaza el «none» del esqueleto y el sismo del voladizo crea su bloque', () => {
    const sheet = wallStart(seed('cantilever_sheet_pile', [{ path: 'ground.water', value: { depth: 3 } }]));
    expect(getAt(sheet.doc, 'ground.water')).toEqual({ depth: 3 });
    const cant = wallStart(seed('cantilever_retaining', [{ path: 'seismic.kh', value: [0.15] }, { path: 'seismic.kv', value: -0.05 }, { path: 'seismic.methods', value: ['mononobe_okabe'] }]));
    expect(getAt(cant.doc, 'seismic')).toEqual({ kh: [0.15], kv: -0.05, methods: ['mononobe_okabe'] });
  });

  it('el empuje sísmico cambia el barrido del esqueleto por el k_h del talud', () => {
    const start = wallStart(seed('earth_thrust', [{ path: 'seismic.kh', value: [0.1] }, { path: 'seismic.kv', value: -0.02 }]));
    expect(getAt(start.doc, 'seismic.kh')).toEqual([0.1]);
    expect(getAt(start.doc, 'seismic.methods')).toEqual(['mononobe_okabe', 'seed_whitman']);
  });

  it('el aviso nombra el talud, los datos copiados, la conversión de k_v si la hubo y los que faltan', () => {
    const patches = [{ path: 'ground.soil.unit_weight', value: 18 }];
    const start = wallStart(seed('cantilever_sheet_pile', patches, { copied: 4, kvConverted: true }));
    const missing = missingFields('cantilever_sheet_pile', start.doc).length;
    expect(start.notice).toBe(`Muro creado desde el talud «ACADS 1(a)»: se copiaron 4 datos y se invirtió el signo de k_v (en el muro, positivo hacia arriba). Complete los ${missing} datos que faltan.`);
    expect(start.noticeSymbols).toBe(true);
    expect(wallStart(seed('cantilever_sheet_pile', patches, { copied: 4 })).notice).toMatch(/^Muro creado desde el talud «ACADS 1\(a\)»: se copiaron 4 datos\. Complete los \d+ datos que faltan\.$/);
  });

  it('el texto del aviso con uno o ningún dato', () => {
    const base = { slopeTitle: 'X', kvConverted: false };
    expect(bridgeNoticeText({ ...base, copied: 1 }, 1)).toBe('Muro creado desde el talud «X»: se copió 1 dato. Complete el dato que falta.');
    expect(bridgeNoticeText({ ...base, copied: 7, kvConverted: true }, 0)).toBe('Muro creado desde el talud «X»: se copiaron 7 datos y se invirtió el signo de k_v (en el muro, positivo hacia arriba). No falta ningún dato.');
    // MB-E31.9: lo que el muro no recibió va en el aviso.
    // MB-E33.2: con algo nombrado el aviso no dice «No falta ningún dato».
    expect(bridgeNoticeText({ ...base, copied: 6, notCarried: ['sismo', 'carga parcial'] }, 0)).toBe('Muro creado desde el talud «X»: se copiaron 6 datos. No se trasladaron: sismo y carga parcial. Revise lo que no se trasladó.');
    expect(bridgeNoticeText({ ...base, copied: 6, notCarried: ['sismo'] }, 2)).toBe('Muro creado desde el talud «X»: se copiaron 6 datos. No se trasladó: sismo. Complete los 2 datos que faltan.');
    expect(bridgeNoticeText({ ...base, copied: 6, kvConverted: true, notCarried: ['a', 'b', 'c'] }, 1)).toContain('(en el muro, positivo hacia arriba). No se trasladaron: a, b y c. Complete el dato que falta.');
    expect(bridgeNoticeText({ ...base, copied: 6, notCarried: [] }, 0)).not.toContain('No se trasladó');
  });
});

// MB3-E15 E15-1: el aviso de un documento nuevo se mantiene al día con los datos que faltan mientras sea el aviso visible.
describe('aviso de documento nuevo al día (MB3-E15 E15-1)', () => {
  it('con 0 datos que faltan, dice que no falta ninguno y manda a «Calcular»', () => {
    expect(newDocumentText('cantilever_retaining', 0)).toBe('No falta ningún dato: pulse «Calcular».');
    expect(newDocumentText('anchored_wall', 0)).toBe('No falta ningún dato: pulse «Calcular».');
    expect(newDocumentText('cantilever_retaining', 1)).toContain('Complete el dato que falta');
  });

  it('wallStart de un documento nuevo (de cualquier tipo) anota de qué tipo es el aviso; los demás arranques no', () => {
    for (const newKind of ['soldier_pile_lagging', 'cantilever_retaining', 'earth_thrust', 'cantilever_sheet_pile'] as const) {
      expect(wallStart({ newKind }).newKind, newKind).toBe(newKind);
    }
    expect(wallStart({ newKind: 'anchored_wall' }).newKind).toBe('anchored_wall');
    expect(wallStart({ text: craig.text, fileName: 'a.ogw.json' }).newKind).toBeUndefined();
    expect(wallStart(undefined).newKind).toBeUndefined();
  });

  it('freshNotice reescribe el aviso con el N de ahora solo si el visible es el del documento nuevo del mismo tipo', () => {
    const shown = newDocumentText('cantilever_sheet_pile', 4);
    const fresh = { kind: 'cantilever_sheet_pile', text: shown } as const;
    expect(freshNotice(shown, fresh, 'cantilever_sheet_pile', 3)).toBe(newDocumentText('cantilever_sheet_pile', 3));
    expect(freshNotice(shown, fresh, 'cantilever_sheet_pile', 1)).toContain('Complete el dato que falta');
    expect(freshNotice(shown, fresh, 'cantilever_sheet_pile', 0)).toBe('No falta ningún dato: pulse «Calcular».');
    // Otro aviso lo reemplaza como hoy; otro tipo de documento o sin anotación, el texto queda como está.
    expect(freshNotice('Documento abierto: a.ogw.json.', fresh, 'cantilever_sheet_pile', 0)).toBe('Documento abierto: a.ogw.json.');
    expect(freshNotice(shown, fresh, 'earth_thrust', 0)).toBe(shown);
    expect(freshNotice(shown, null, 'cantilever_sheet_pile', 0)).toBe(shown);
    expect(freshNotice(null, fresh, 'cantilever_sheet_pile', 0)).toBeNull();
  });
});
