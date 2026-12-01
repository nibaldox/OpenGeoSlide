import { describe, expect, it, beforeAll } from 'vitest';
import { WALL_EXAMPLES } from './examples';
import { getAt, setAt, issuesAt, type Doc, type Issue } from './form';
import { validateLocal02, type Kind02 } from './form02';
import { loadRealWallModule, wallWasmBuilt } from './realWasm';
import type { WallModule } from './wasm';

// Los mensajes y rutas de la validación local (form02.ts) contra los del motor WASM (crates/ogs-wall, MB-WD): cada caso
// rompe un solo campo; el motor debe dar la misma ruta y el mismo mensaje que la validación local.

const example = (file: string): Doc => JSON.parse(WALL_EXAMPLES.find((e) => e.file === file)?.text ?? 'null') as Doc;

interface Case {
  name: string;
  kind: Kind02;
  doc: () => Doc;
  mutate: (d: Doc) => Doc;
  path: string;
  message: string;
}

const CASES: Case[] = [
  // Muro en voladizo (S2 y Craig)
  { name: 'altura del vástago cero', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'wall.stem.height', 0), path: 'wall.stem.height', message: 'debe ser mayor que 0' },
  { name: 'talón negativo', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'wall.base.heel', -1), path: 'wall.base.heel', message: 'debe ser mayor o igual que 0' },
  { name: 'llave fuera de la losa', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'wall.key', { depth: 0.5, width: 1.5, offset: 2 }), path: 'wall.key', message: 'la llave debe quedar bajo la losa (offset + width ≤ B)' },
  { name: 'cohesión del relleno', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'ground.backfill.cohesion', 5), path: 'ground.backfill.cohesion', message: 'solo se admite 0 en el relleno (arena sin cohesión)' },
  { name: 'φ′ de la cimentación', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'ground.foundation.friction_angle', 55), path: 'ground.foundation.friction_angle', message: 'debe estar entre 0 y 50 grados, sin incluirlos' },
  { name: 'sobrecarga negativa', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'ground.surcharge', -1), path: 'ground.surcharge', message: 'debe ser mayor o igual que 0' },
  { name: 'agua distinta de none', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'ground.water', 'water_table'), path: 'ground.water', message: 'solo se admite "none"' },
  { name: 'razón de roce 1,5', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'interface.wall_friction_ratio', 1.5), path: 'interface.wall_friction_ratio', message: 'debe estar entre 0 y 1' },
  {
    name: 'ángulo de roce de la base',
    kind: 'cantilever_retaining',
    doc: () => example('sintetico_s2_muro'),
    mutate: (d) => setAt(setAt(d, 'interface.base_friction_ratio', undefined), 'interface.base_friction', 40),
    path: 'interface.base_friction',
    message: 'debe estar entre 0 y 30 grados',
  },
  { name: 'reducción del pasivo 1,2', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'stability.passive.reduction', 1.2), path: 'stability.passive.reduction', message: 'debe ser mayor que 0 y como máximo 1' },
  { name: 'profundidad del pasivo negativa', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'stability.passive.depth', -0.2), path: 'stability.passive.depth', message: 'debe ser mayor o igual que 0' },
  { name: 'k_h con from > to', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.kh', { from: 0.7, to: 0, step: 0.05 }), path: 'seismic.kh', message: 'from debe ser menor o igual que to' },
  { name: 'k_h con paso que no divide', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.kh.step', 0.3), path: 'seismic.kh', message: 'to − from debe ser múltiplo de step' },
  { name: 'k_h de lista vacía', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.kh', []), path: 'seismic.kh', message: 'no puede estar vacío' },
  { name: 'k_h de lista con negativo', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.kh', [0.1, -0.2]), path: 'seismic.kh[1]', message: 'debe ser mayor o igual que 0' },
  { name: 'k_v de 1', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.kv', 1), path: 'seismic.kv', message: 'debe estar entre −1 y 1, sin incluirlos' },
  { name: 'sin métodos sísmicos', kind: 'cantilever_retaining', doc: () => example('sintetico_s2_muro'), mutate: (d) => setAt(d, 'seismic.methods', []), path: 'seismic.methods', message: 'indique uno o dos métodos distintos' },
  { name: 'versión 0.1 con un tipo nuevo', kind: 'cantilever_retaining', doc: () => example('craig_ejemplo_6_4'), mutate: (d) => setAt(d, 'version', '0.1'), path: 'version', message: 'el tipo "cantilever_retaining" pide "version": "0.2"' },
  // Empuje sísmico (Kramer)
  { name: 'altura cero', kind: 'earth_thrust', doc: () => example('kramer_ejemplo_11_1'), mutate: (d) => setAt(d, 'wall.height', 0), path: 'wall.height', message: 'debe ser mayor que 0' },
  { name: 'roce mayor que φ′', kind: 'earth_thrust', doc: () => example('kramer_ejemplo_11_1'), mutate: (d) => setAt(d, 'interface.wall_friction', 40), path: 'interface.wall_friction', message: 'debe estar entre 0 y 34 grados' },
  { name: 'k_h de lista vacía (sismo)', kind: 'earth_thrust', doc: () => example('kramer_ejemplo_11_1'), mutate: (d) => setAt(d, 'seismic.kh', []), path: 'seismic.kh', message: 'no puede estar vacío' },
  // Tablestaca (Das y S3)
  { name: 'altura retenida cero', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'wall.retained_height', 0), path: 'wall.retained_height', message: 'debe ser mayor que 0' },
  { name: 'γ_sat no mayor que γ_w', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'ground.soil.unit_weight_sat', 9), path: 'ground.soil.unit_weight_sat', message: 'debe ser mayor que γ_w = 9,81 kN/m³' },
  { name: 'nivel por debajo de la altura', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'ground.water.depth', 6), path: 'ground.water.depth', message: 'debe estar entre 0 y retained_height' },
  { name: 'γ_w cero', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'ground.water.unit_weight', 0), path: 'ground.water.unit_weight', message: 'debe ser mayor que 0' },
  { name: 'φ′ de 55', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'ground.soil.friction_angle', 55), path: 'ground.soil.friction_angle', message: 'debe estar entre 0 y 50 grados, sin incluirlos' },
  { name: 'cohesión de la tablestaca', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'ground.soil.cohesion', 2), path: 'ground.soil.cohesion', message: 'solo se admite 0 en el relleno (arena sin cohesión)' },
  { name: 'FS del pasivo 0,5', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'design.passive_factor_of_safety', 0.5), path: 'design.passive_factor_of_safety', message: 'debe ser mayor o igual que 1' },
  { name: 'incremento negativo', kind: 'cantilever_sheet_pile', doc: () => example('das_tablestaca'), mutate: (d) => setAt(d, 'design.embedment_increase', -0.1), path: 'design.embedment_increase', message: 'debe ser mayor o igual que 0' },
];

let mod: WallModule | null = null;

beforeAll(async () => {
  mod = await loadRealWallModule();
});

/** Ruta y mensaje de un error `InvalidDocument: ruta: mensaje` del motor (o `null` si el motor acepta el documento). */
function engineIssue(text: string): { path: string; message: string } | null {
  try {
    (mod as WallModule).wall_design_json(text);
    return null;
  } catch (error) {
    const text2 = String(error);
    const match = /^InvalidDocument: ([^:]*): ([\s\S]*)$/.exec(text2);
    if (match) return { path: match[1] ?? '', message: match[2] ?? '' };
    return { path: '', message: text2 };
  }
}

const find = (issues: Issue[], path: string, message: string): boolean => issuesAt(issues, path).some((i) => i.message === message);

describe.skipIf(!wallWasmBuilt)('validación local frente al motor WASM: mismas rutas y mensajes', () => {
  it.each(CASES.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const doc = c.mutate(c.doc());
    const text = JSON.stringify(doc);
    const fromEngine = engineIssue(text);
    expect(fromEngine, 'el motor rechaza el documento').not.toBeNull();
    expect(fromEngine).toEqual({ path: c.path, message: c.message });
    expect(find(validateLocal02(doc, c.kind), c.path, c.message), 'la validación local da la misma ruta y mensaje').toBe(true);
  });

  // Un dato que falta: el motor rechaza el documento y la validación local no (MB-E26.4). La ausencia la cuentan «Faltan N datos» y el
  // estado de faltante del paso; la validación local queda para los valores inválidos.
  const ABSENT: { name: string; kind: Kind02; file: string; mutate: (d: Doc) => Doc; path: string; message: string }[] = [
    { name: 'sin roce del muro', kind: 'cantilever_retaining', file: 'sintetico_s2_muro', mutate: (d) => setAt(d, 'interface.wall_friction_ratio', undefined), path: 'interface', message: 'indique exactamente uno de wall_friction_ratio y wall_friction' },
    { name: 'teorías vacías', kind: 'cantilever_retaining', file: 'sintetico_s2_muro', mutate: (d) => setAt(d, 'stability.theories', []), path: 'stability.theories', message: 'indique una o dos teorías distintas' },
    { name: 'con agua sin γ_sat', kind: 'cantilever_sheet_pile', file: 'das_tablestaca', mutate: (d) => setAt(d, 'ground.soil.unit_weight_sat', undefined), path: 'ground.soil.unit_weight_sat', message: 'es obligatorio con agua' },
  ];
  it.each(ABSENT.map((c) => [c.name, c] as const))('dato que falta · %s: el motor lo rechaza y la validación local no da incidencia', (_name, c) => {
    const doc = c.mutate(example(c.file));
    expect(engineIssue(JSON.stringify(doc))).toEqual({ path: c.path, message: c.message });
    expect(validateLocal02(doc, c.kind).filter((i) => i.path === c.path)).toEqual([]);
  });

  it('los ejemplos 0.2 pasan el motor y la validación local', () => {
    for (const file of ['craig_ejemplo_6_4', 'sintetico_s2_muro', 'kramer_ejemplo_11_1', 'das_tablestaca', 'sintetico_s3_tablestaca']) {
      const doc = example(file);
      expect(engineIssue(JSON.stringify(doc)), file).toBeNull();
      expect(getAt(doc, 'version'), file).toBe('0.2');
    }
  });
});
