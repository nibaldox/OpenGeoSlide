import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CATALOG,
  DEFAULTS,
  densitiesOf,
  effective,
  getAt,
  gridCheck,
  issuesAt,
  parseDocumentText,
  parsePath,
  setAt,
  table6Row,
  unboundedDefault,
  validateLocal,
  type Doc,
  type Issue,
} from './form';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import { WALL_EXAMPLES } from './examples';

const fhwa = (): Doc => JSON.parse(WALL_EXAMPLES[0].text) as Doc;
const s1 = (): Doc => JSON.parse(WALL_EXAMPLES[1].text) as Doc;

function messageAt(issues: Issue[], path: string): string | undefined {
  return issuesAt(issues, path)[0]?.message;
}

describe('lectura del texto', () => {
  it('acepta un objeto JSON', () => {
    const parsed = parseDocumentText(WALL_EXAMPLES[0].text);
    expect(parsed.ok).toBe(true);
  });

  it('rechaza lo que no es JSON y lo que no es objeto, con el mensaje en español', () => {
    const broken = parseDocumentText('{"format": ');
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.message.startsWith('el texto no es un JSON válido: ')).toBe(true);
    expect(parseDocumentText('[]')).toEqual({ ok: false, message: 'el documento debe ser un objeto JSON' });
  });
});

describe('caminos', () => {
  it('parsePath lee índices entre corchetes', () => {
    expect(parsePath('anchors.rows[1].depth')).toEqual(['anchors', 'rows', 1, 'depth']);
    expect(parsePath('pile.catalog[0].section_modulus')).toEqual(['pile', 'catalog', 0, 'section_modulus']);
  });

  it('getAt devuelve el valor o undefined si el camino no existe', () => {
    expect(getAt(fhwa(), 'anchors.rows[1].depth')).toBe(6.25);
    expect(getAt(fhwa(), 'anchors.rows[5].depth')).toBeUndefined();
    expect(getAt(fhwa(), 'optimization.spacing.from')).toBe(2);
    expect(getAt(s1(), 'optimization.objective')).toEqual({ embedment: 'minimum', count: 'ceil' });
    expect(getAt(fhwa(), 'optimization.objective.count')).toBe('ceil');
  });
});

describe('setAt: escritura sin pérdida', () => {
  it('cambia solo el campo indicado y no toca el original', () => {
    const doc = fhwa();
    const next = setAt(doc, 'wall.height', 12);
    expect(getAt(next, 'wall.height')).toBe(12);
    expect(getAt(doc, 'wall.height')).toBe(10);
    expect(getAt(next, 'wall.shaft_diameter')).toBe(0.6);
    expect(next.optimization).toBe(doc.optimization);
  });

  it('value undefined quita el campo; si el campo no existe, devuelve el mismo documento', () => {
    const doc = fhwa();
    const removed = setAt(doc, 'ground.surcharge', undefined);
    expect(getAt(removed, 'ground.surcharge')).toBeUndefined();
    expect(getAt(doc, 'ground.surcharge')).toBe(11);
    // Sin tramo libre en el documento, quitar un campo de él no crea nada.
    const bare = fhwa();
    delete (bare.anchors as Doc).unbonded;
    const same = setAt(bare, 'anchors.unbonded.margin', undefined);
    expect(same).toBe(bare);
    expect(same).not.toHaveProperty('anchors.unbonded');
  });

  it('crea los objetos intermedios que faltan', () => {
    const doc = fhwa();
    delete (doc.anchors as Doc).unbonded;
    const next = setAt(doc, 'anchors.unbonded.margin', 2.5);
    expect(getAt(next, 'anchors.unbonded')).toEqual({ margin: 2.5 });
    expect(getAt(doc, 'anchors.unbonded')).toBeUndefined();
  });

  it('cambia un elemento de un arreglo sin mover el resto', () => {
    const next = setAt(fhwa(), 'anchors.rows[1].depth', 6.0);
    expect(getAt(next, 'anchors.rows')).toEqual([{ depth: 2.5 }, { depth: 6.0 }]);
  });

  it('un documento sin cambios queda igual al abrirlo y volver a escribir el mismo valor', () => {
    const doc = fhwa();
    const again = setAt(doc, 'wall.height', getAt(doc, 'wall.height'));
    expect(again).toEqual(doc);
  });
});

describe('valores efectivos (omisiones del contrato, sin escribirlas)', () => {
  it('muestra las omisiones cuando los campos no están', () => {
    const doc = s1();
    expect(effective(doc).surcharge).toBe(10);
    expect(effective(doc).surchargeIsDefault).toBe(false);
    const bare = s1();
    delete (bare.ground as Doc).surcharge;
    delete (bare.anchors as Doc).unbonded;
    delete (bare.pile as Doc).catalog;
    delete ((bare.pile as Doc).embedment as Doc).active_pressure;
    const eff = effective(bare);
    expect(eff.surcharge).toBe(DEFAULTS.surcharge);
    expect(eff.surchargeIsDefault).toBe(true);
    expect(eff.unboundedMin).toBeUndefined();
    expect(eff.unboundedMinIsDefault).toBe(true);
    expect(eff.margin).toBe('auto');
    expect(eff.marginIsDefault).toBe(true);
    expect(eff.activePressure).toBe(true);
    expect(eff.activePressureIsDefault).toBe(true);
    expect(eff.catalogBuiltin).toBe(true);
    expect(eff.objectiveEmbedment).toBe('minimum');
    expect(eff.objectiveCount).toBe('ceil');
    // Leer los valores por omisión no escribe nada en el documento.
    expect(bare).toEqual(JSON.parse(JSON.stringify(bare)));
    expect(bare).not.toHaveProperty('ground.surcharge');
    expect(getAt(bare, 'ground.surcharge')).toBeUndefined();
  });

  it('el tramo libre mínimo por omisión depende del elemento: 4,5 con torón, 3,0 con barra', () => {
    expect(unboundedDefault(s1())).toBe(4.5);
    const bar = s1();
    (bar.anchors as Doc).tendon = { type: 'bar' };
    expect(unboundedDefault(bar)).toBe(3.0);
  });

  it('lee los valores escritos cuando existen', () => {
    const eff = effective(fhwa());
    expect(eff.activePressure).toBe(true);
    expect(eff.activePressureIsDefault).toBe(false);
    const custom = setAt(setAt(fhwa(), 'pile.embedment.active_pressure', false), 'optimization.objective', {
      embedment: 'adopted',
      count: 'linear',
    });
    const eff2 = effective(custom);
    expect(eff2.activePressure).toBe(false);
    expect(eff2.objectiveEmbedment).toBe('adopted');
    expect(eff2.objectiveCount).toBe('linear');
  });
});

describe('tabla 6 de FHWA y catálogo integrado', () => {
  it('la fila de arena y grava media vale 220 kN/m con N 11–30', () => {
    expect(table6Row('sand_and_gravel', 'medium_dense')).toEqual({ soil: 'sand_and_gravel', density: 'medium_dense', spt: [11, 30], transfer: 220 });
  });

  it('las densidades de cada suelo son las de la tabla; una combinación inválida no tiene fila', () => {
    expect(densitiesOf('sand')).toEqual(['loose', 'medium_dense', 'dense']);
    expect(densitiesOf('silt_clay_low_plasticity')).toEqual(['stiff', 'hard']);
    expect(table6Row('sand', 'stiff')).toBeUndefined();
  });

  it('el catálogo integrado tiene los cinco W del motor, con W16x26 = 629,2632576 cm³', () => {
    expect(BUILTIN_CATALOG.map((p) => p.id)).toEqual(['W16x26', 'W14x30', 'W16x31', 'W18x35', 'W18x40']);
    expect(Math.abs((BUILTIN_CATALOG[0]?.section_modulus ?? 0) - 629.2632576)).toBeLessThan(1e-9);
  });
});

describe('validación local: documentos de ejemplo', () => {
  it('FHWA y S1 no tienen errores locales', () => {
    expect(validateLocal(fhwa())).toEqual([]);
    expect(validateLocal(s1())).toEqual([]);
  });
});

describe('validación local: reglas de §5 con sus mensajes y rutas', () => {
  const cases: [string, (doc: Doc) => Doc, string, string][] = [
    ['altura cero', (d) => setAt(d, 'wall.height', 0), 'wall.height', 'debe ser mayor que 0'],
    ['φ′ de 55 bajo el fondo', (d) => setAt(d, 'ground.below_subgrade.friction_angle', 55), 'ground.below_subgrade.friction_angle', 'debe estar entre 0 y 50 grados, sin incluirlos'],
    ['cohesión 5', (d) => setAt(d, 'ground.retained.cohesion', 5), 'ground.retained.cohesion', 'solo se admite 0 en la versión 0.1 (arena sin cohesión)'],
    ['agua', (d) => setAt(d, 'ground.water', 'water_table'), 'ground.water', 'solo se admite "none" en la versión 0.1'],
    ['tres filas', (d) => setAt(d, 'anchors.rows', [{ depth: 2.5 }, { depth: 4 }, { depth: 6.25 }]), 'anchors.rows', 'se requieren exactamente 2 filas de anclajes (hay 3)'],
    ['z₁ ≥ z₂', (d) => setAt(d, 'anchors.rows[0].depth', 6.5), 'anchors.rows[0].depth', 'las profundidades deben cumplir 0 < z₁ < z₂ < H'],
    ['z₂ ≥ H', (d) => setAt(d, 'anchors.rows[1].depth', 10), 'anchors.rows[1].depth', 'las profundidades deben cumplir 0 < z₁ < z₂ < H'],
    ['θ = 50', (d) => setAt(d, 'anchors.inclination', 50), 'anchors.inclination', 'debe estar entre 0 y 45 grados'],
    ['barra con SMTS', (d) => setAt(d, 'anchors.tendon', { type: 'bar', strand_smts: 260.7 }), 'anchors.tendon.strand_smts', 'no corresponde con type "bar"'],
    ['tabla 6 arena firme', (d) => setAt(d, 'anchors.bond.ultimate_transfer', { table: 'fhwa_table_6', soil: 'sand', density: 'stiff' }), 'anchors.bond.ultimate_transfer', 'combinación no válida de la tabla 6 de FHWA: soil "sand" con density "stiff"'],
    ['bulbo máx < mín', (d) => setAt(d, 'anchors.bond.max_length', 4), 'anchors.bond.max_length', 'debe ser mayor o igual que min_length'],
    ['allowable_ratio 1,2', (d) => setAt(d, 'pile.allowable_ratio', 1.2), 'pile.allowable_ratio', 'debe ser mayor que 0 y como máximo 1'],
    ['holgura 0,3 con b 0,6', (d) => setAt(d, 'pile.radial_clearance', 0.3), 'pile.radial_clearance', 'la holgura deja sin espacio útil la perforación (b − 2·holgura ≤ 0)'],
    ['catálogo vacío', (d) => setAt(d, 'pile.catalog', []), 'pile.catalog', 'el catálogo debe tener al menos un perfil'],
    [
      'id repetido',
      (d) =>
        setAt(d, 'pile.catalog', [
          { id: 'W14x30', section_modulus: 42, depth: 350, flange_width: 170 },
          { id: 'W14x30', section_modulus: 50, depth: 350, flange_width: 170 },
        ]),
      'pile.catalog',
      'id repetido: "W14x30"',
    ],
    ['Broms imposible', (d) => setAt(d, 'pile.embedment.factor_of_safety', 100), 'pile.embedment.factor_of_safety', 'con este factor de seguridad el pasivo reducido no supera al activo (3·K_P/FS ≤ K_A): no hay empotramiento finito'],
    ['grilla con from > to', (d) => setAt(d, 'optimization.spacing', { from: 3.6, to: 2, step: 0.2 }), 'optimization.spacing', 'from debe ser menor o igual que to'],
    ['paso cero', (d) => setAt(d, 'optimization.spacing.step', 0), 'optimization.spacing', 'step debe ser mayor que 0'],
    ['to − from no múltiplo', (d) => setAt(d, 'optimization.spacing.step', 0.3), 'optimization.spacing', 'to − from debe ser múltiplo de step'],
    ['más de 6 decimales', (d) => setAt(d, 'optimization.spacing.step', 0.0000001), 'optimization.spacing', 'la grilla admite como máximo 6 decimales'],
    ['θ fuera de 0–45', (d) => setAt(d, 'optimization.inclination.from', -1), 'optimization.inclination.from', 'debe estar entre 0 y 45 grados'],
    [
      'producto mayor que 10 000',
      (d) =>
        setAt(setAt(d, 'optimization.spacing', { from: 0.1, to: 1000, step: 0.1 }), 'optimization.inclination', { from: 10, to: 30, step: 5 }),
      'optimization',
      'la grilla tiene más de 10000 alternativas',
    ],
  ];

  it.each(cases)('%s', (_name, mutate, path, message) => {
    const issues = validateLocal(mutate(fhwa()));
    expect(messageAt(issues, path)).toBe(message);
  });

  it('el aviso de versión, formato y unidades usa el texto del motor', () => {
    const doc = fhwa();
    const issues = validateLocal({ ...doc, version: '0.9', format: 'otro', units: 'US', wall: { ...(doc.wall as Doc), type: 'sheet' } });
    expect(messageAt(issues, 'version')).toBe('versión no admitida: "0.9"; este motor lee la 0.1 y la 0.2');
    expect(messageAt(issues, 'format')).toBe('se esperaba "opengeoslide-wall"');
    expect(messageAt(issues, 'units')).toBe('solo se admite "SI"');
    expect(messageAt(issues, 'wall.type')).toBe('tipo de muro no admitido: "sheet"');
  });

  it('la Parte 1 acepta la versión 0.2 del documento (el tipo sigue siendo el muro berlinés)', () => {
    expect(validateLocal({ ...fhwa(), version: '0.2' }).some((i) => i.path === 'version')).toBe(false);
  });

  it('un campo ausente o de otro tipo no genera error local (lo dice el motor)', () => {
    const doc = fhwa();
    delete (doc.wall as Doc).height;
    expect(validateLocal(doc).some((i) => i.path === 'wall.height')).toBe(false);
  });
});

describe('gridCheck (§2.5)', () => {
  it('cuenta los valores de la grilla de FHWA', () => {
    expect(gridCheck(2, 3.6, 0.2)).toEqual({ message: null, count: 9 });
    expect(gridCheck(10, 30, 5)).toEqual({ message: null, count: 5 });
  });

  it('reconoce los errores de §5', () => {
    expect(gridCheck(3, 2, 0.2).message).toBe('from debe ser menor o igual que to');
    expect(gridCheck(2, 3, 0).message).toBe('step debe ser mayor que 0');
    expect(gridCheck(2, 3.6, 0.3).message).toBe('to − from debe ser múltiplo de step');
    expect(gridCheck(2, 3, 1e-7).message).toBe('la grilla admite como máximo 6 decimales');
  });
});

describe.skipIf(!wallWasmBuilt)('validación local frente al motor: mismos mensajes y rutas', () => {
  // Cada caso rompe una sola regla. El motor tiene que devolver `InvalidDocument: <ruta>: <mensaje>` igual.
  const engineCases: [string, (doc: Doc) => Doc][] = [
    ['altura cero', (d) => setAt(d, 'wall.height', 0)],
    ['φ′ de 55 bajo el fondo', (d) => setAt(d, 'ground.below_subgrade.friction_angle', 55)],
    ['agua', (d) => setAt(d, 'ground.water', 'water_table')],
    ['tres filas', (d) => setAt(d, 'anchors.rows', [{ depth: 2.5 }, { depth: 4 }, { depth: 6.25 }])],
    ['z₂ ≥ H', (d) => setAt(d, 'anchors.rows[1].depth', 10)],
    ['θ = 50', (d) => setAt(d, 'anchors.inclination', 50)],
    ['tabla 6 arena firme', (d) => setAt(d, 'anchors.bond.ultimate_transfer', { table: 'fhwa_table_6', soil: 'sand', density: 'stiff' })],
    ['bulbo máx < mín', (d) => setAt(d, 'anchors.bond.max_length', 4)],
    ['holgura 0,3', (d) => setAt(d, 'pile.radial_clearance', 0.3)],
    ['Broms imposible', (d) => setAt(d, 'pile.embedment.factor_of_safety', 100)],
    ['grilla con from > to', (d) => setAt(d, 'optimization.spacing', { from: 3.6, to: 2, step: 0.2 })],
    ['to − from no múltiplo', (d) => setAt(d, 'optimization.spacing.step', 0.3)],
  ];

  it.each(engineCases)('%s: el informe de error del motor coincide con la validación local', async (_name, mutate) => {
    const mod = await loadRealWallModule();
    if (!mod) throw new Error('el módulo WASM debía estar generado');
    const doc = mutate(fhwa());
    const local = validateLocal(doc);
    expect(local.length).toBeGreaterThan(0);
    const first = local[0] as Issue;
    let engineText = '';
    try {
      mod.wall_design_json(JSON.stringify(doc));
    } catch (error) {
      engineText = String(error);
    }
    expect(engineText).toBe(`InvalidDocument: ${first.path}: ${first.message}`);
  });
});

describe('un dato que falta no es un error de la validación local (MB-E26.4)', () => {
  it('torón sin SMTS: no hay incidencia; la ausencia la cuenta «Faltan N datos»', () => {
    const doc = setAt(fhwa(), 'anchors.tendon', { type: 'strand' });
    expect(validateLocal(doc).filter((i) => i.path === 'anchors.tendon.strand_smts')).toEqual([]);
    // Con un valor, sigue siendo positivo.
    expect(validateLocal(setAt(doc, 'anchors.tendon.strand_smts', -1)).map((i) => i.path)).toContain('anchors.tendon.strand_smts');
  });
});
