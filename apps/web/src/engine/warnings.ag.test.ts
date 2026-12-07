// AG WEB-avisos (F10.8, E20b, E20i): el inventario de los avisos y motivos del bloque AG sale del código del motor, y la web los traduce, los
// clasifica y los lleva a su control. Más la coherencia de las tres listas de avisos informativos (motor, arnés diferencial y web).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ENGINE_REASON_CODES, ENGINE_WARNING_CODES, INFORMATIVE_ENGINE_WARNINGS, describeWarning, warningPath } from './warnings';

const root = (rel: string): string => fileURLToPath(new URL(`../../../../${rel}`, import.meta.url));
const readIf = (rel: string): string | null => (existsSync(root(rel)) ? readFileSync(root(rel), 'utf8') : null);

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 1. Inventario desde el código del motor
// ---------------------------------------------------------------------------------------------------------------------------------------------

const ENGINE_FILES = ['crates/ogs-core/src/pore.rs', 'crates/ogs-core/src/drawdown.rs', 'crates/ogs-core/src/lib.rs'];
const methodsDir = 'crates/ogs-core/src/methods';
const haveSource = ENGINE_FILES.every((f) => existsSync(root(f))) && existsSync(root(methodsDir));
const sourceFiles = (): string[] => [...ENGINE_FILES, ...readdirSync(root(methodsDir)).filter((f) => f.endsWith('.rs')).map((f) => `${methodsDir}/${f}`)];

/** Constantes `const X: &str = "codigo_en_snake_case";` del código del motor: los códigos de aviso y de motivo (no los textos, ni las rutas). */
function engineCodeConstants(): Map<string, string> {
  const out = new Map<string, string>();
  for (const file of sourceFiles()) {
    const text = readFileSync(root(file), 'utf8');
    for (const m of text.matchAll(/^\s*(?:pub(?:\([a-z]+\))?\s+)?const\s+([A-Z0-9_]+):\s*&str\s*=\s*"([a-z][a-z0-9]*(?:_[a-z0-9]+)+)"\s*;/gm)) {
      out.set(m[2] as string, `${file}: ${m[1]}`);
    }
  }
  return out;
}

/** Códigos que están en esos archivos pero no son avisos ni motivos (no hay ninguno con `_` hoy; `undefined` no lo cumple). */
const NOT_A_CODE = new Set<string>(['tension_crack_not_reached']); // motivo de la grieta (F5.7): lo trata errors.ts desde E15l-16, fuera del bloque AG

const AG_WARNINGS = [
  'pond_vs_material_line',
  'pore_grid_extrapolated',
  'rapid_drawdown_stage1_unstable',
  'rapid_drawdown_kc_clamped',
  'rapid_drawdown_kc_fallback',
  'rapid_drawdown_u_clipped',
  'rapid_drawdown_no_undrained',
  'interslice_shear_exceeds_strength',
  'interslice_shear_not_evaluated',
  'dry_unit_weight_sat_ignored',
] as const;

describe('inventario de los avisos y motivos del motor (F10.8, E20b, E20i, E20j)', () => {
  it.skipIf(!haveSource)('cada código de pore.rs, drawdown.rs, lib.rs y methods/ tiene texto en el catálogo de la web', () => {
    const codes = engineCodeConstants();
    expect(codes.size, 'no se leyó ninguna constante del motor').toBeGreaterThan(15);
    const known = new Set<string>([...ENGINE_WARNING_CODES, ...ENGINE_REASON_CODES]);
    const missing = [...codes].filter(([code]) => !known.has(code) && !NOT_A_CODE.has(code)).map(([code, where]) => `${code} (${where})`);
    expect(missing).toEqual([]);
    for (const [code] of codes) {
      if (NOT_A_CODE.has(code)) continue;
      const info = describeWarning(code);
      expect(info.text, `${code} sin traducción`).not.toBe(code);
    }
  });

  it.skipIf(!haveSource)('el inventario incluye los códigos que nombra el brief', () => {
    const codes = [...engineCodeConstants().keys()];
    for (const code of [...AG_WARNINGS, 'pore_grid_outside', 'rapid_drawdown_non_finite_strength']) expect(codes, code).toContain(code);
  });

  it('los motivos de superficie inválida del bloque AG son dos y se leen como aviso', () => {
    expect([...ENGINE_REASON_CODES].sort()).toEqual(['pore_grid_outside', 'rapid_drawdown_non_finite_strength']);
    for (const code of ENGINE_REASON_CODES) {
      const info = describeWarning(code);
      expect(info.severity, code).toBe('aviso');
      expect(info.text, code).not.toBe(code);
      expect(info.text.endsWith('.'), code).toBe(true);
      expect(info.text, code).not.toMatch(/\bwasm\b|ogs-core|deny_unknown_fields|E20|F10|\bu \(/);
    }
  });

  it('el motivo `rapid_drawdown_non_finite_strength` explica la causa y nombra la envolvente R', () => {
    const { text } = describeWarning('rapid_drawdown_non_finite_strength');
    expect(text).toContain('desembalse rápido');
    expect(text).toMatch(/envolvente R/);
    expect(text).toMatch(/c_r/);
  });

  it('los textos del bloque AG no usan voseo', () => {
    // Las formas verbales de vos; «más», «además» o «después» terminan igual y no cuentan.
    const voseo = /(?<!\p{L})(usted|vos|revisá|agregá|elegí|usá|probá|compará|fijate|tenés|podés|querés|sabés|considerá|indicá)(?!\p{L})/iu; // `\b` no ve las vocales con tilde
    for (const code of [...AG_WARNINGS, ...ENGINE_REASON_CODES]) expect(describeWarning(code).text, code).not.toMatch(voseo);
    expect(voseo.test('revisá')).toBe(true);
  });

  const SEVERITY: Record<(typeof AG_WARNINGS)[number] | 'pore_grid_outside' | 'rapid_drawdown_non_finite_strength', 'nota' | 'aviso'> = {
    pond_vs_material_line: 'nota',
    pore_grid_extrapolated: 'nota',
    pore_grid_outside: 'aviso',
    rapid_drawdown_stage1_unstable: 'aviso',
    rapid_drawdown_kc_clamped: 'aviso',
    rapid_drawdown_kc_fallback: 'aviso',
    rapid_drawdown_u_clipped: 'aviso',
    rapid_drawdown_no_undrained: 'nota',
    rapid_drawdown_non_finite_strength: 'aviso',
    interslice_shear_exceeds_strength: 'aviso',
    interslice_shear_not_evaluated: 'nota',
    dry_unit_weight_sat_ignored: 'nota',
  };

  it('la clasificación sigue la del motor: informativos como nota, el resto como aviso', () => {
    for (const [code, severity] of Object.entries(SEVERITY)) expect(describeWarning(code).severity, code).toBe(severity);
  });

  it('los informativos del bloque AG están en la lista de informativos y los de atención no', () => {
    const informative = new Set<string>(INFORMATIVE_ENGINE_WARNINGS);
    for (const [code, severity] of Object.entries(SEVERITY)) expect(informative.has(code), code).toBe(severity === 'nota');
  });

  it('todos los avisos del bloque AG tienen destino (puntero) en el mapa de navegación, salvo el motivo que se lleva por su texto', () => {
    for (const code of AG_WARNINGS) expect(warningPath(code), code).not.toBeNull();
    expect(warningPath('pore_grid_outside')).toBe('/water/pore_grids');
    expect(warningPath('rapid_drawdown_non_finite_strength')).toBe('/analysis/rapid_drawdown');
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 2. Coherencia de las tres listas de avisos informativos
// ---------------------------------------------------------------------------------------------------------------------------------------------

/** Cadenas entre comillas de un bloque, sin los comentarios `//` ni `#` de línea. */
function quoted(block: string, comment: '//' | '#'): string[] {
  const out: string[] = [];
  for (const line of block.split('\n')) {
    const code = line.split(comment === '//' ? /\/\/.*$/ : /#.*$/)[0] as string;
    for (const m of code.matchAll(/"([^"]+)"/g)) out.push(m[1] as string);
  }
  return out;
}

const acceptanceRs = readIf('crates/ogs-core/tests/acceptance.rs');
const runPy = readIf('verification/differential/run.py');
const haveLists = acceptanceRs !== null && runPy !== null;

function rustList(): string[] {
  const m = /const INFORMATIVE_WARNINGS:\s*&\[&str\]\s*=\s*&\[([\s\S]*?)\];/.exec(acceptanceRs as string);
  expect(m, 'no se encuentra INFORMATIVE_WARNINGS en acceptance.rs').not.toBeNull();
  return quoted(m![1] as string, '//');
}
function pythonList(): string[] {
  const m = /OGS_INFORMATIVE_WARNINGS\s*=\s*\(([\s\S]*?)\n\)/.exec(runPy as string);
  expect(m, 'no se encuentra OGS_INFORMATIVE_WARNINGS en run.py').not.toBeNull();
  return quoted(m![1] as string, '#');
}

describe('las tres listas de avisos informativos coinciden (F10.8)', () => {
  it.skipIf(!haveLists)('acceptance.rs, run.py y warnings.ts tienen los mismos códigos', () => {
    const rs = rustList();
    const py = pythonList();
    expect(rs.length).toBeGreaterThan(20);
    expect(new Set(rs).size, 'repetidos en acceptance.rs').toBe(rs.length);
    expect(new Set(py).size, 'repetidos en run.py').toBe(py.length);
    expect([...py].sort(), 'run.py ≠ acceptance.rs').toEqual([...rs].sort());
    expect([...INFORMATIVE_ENGINE_WARNINGS].sort(), 'warnings.ts ≠ acceptance.rs').toEqual([...rs].sort());
  });

  it('la lista de la web no repite códigos y todos están en el catálogo del motor', () => {
    expect(new Set(INFORMATIVE_ENGINE_WARNINGS).size).toBe(INFORMATIVE_ENGINE_WARNINGS.length);
    for (const code of INFORMATIVE_ENGINE_WARNINGS) expect(ENGINE_WARNING_CODES as readonly string[], code).toContain(code);
  });

  it('un informativo se muestra como nota, salvo las juntas (E18l §2: «avisos informativos» que la web destaca)', () => {
    const JOINTS = new Set(['joint_step', 'joint_tie']);
    for (const code of INFORMATIVE_ENGINE_WARNINGS) {
      // negative_lambda sube a aviso solo junto con negative_effective_normal_major (R15B-03): sin contexto es nota.
      expect(describeWarning(code).severity, code).toBe(JOINTS.has(code) ? 'aviso' : 'nota');
    }
  });

  it('las notas de la web fuera de la lista del motor son tres, con su razón (no entran en las baterías de aceptación)', () => {
    const informative = new Set<string>(INFORMATIVE_ENGINE_WARNINGS);
    const notesOutside = ENGINE_WARNING_CODES.filter((c) => describeWarning(c).severity === 'nota' && !informative.has(c)).sort();
    // janbu_correction_extrapolated (E13l-1), non_circular_global_no_candidates (F7.2) y rigid_wall_crossed (MB-E35): el motor las emite como notas
    // pero ningún caso de aceptación ni de la batería diferencial las produce, así que no están en esas listas. Si una entra, se agrega aquí y en las tres.
    expect(notesOutside).toEqual(['janbu_correction_extrapolated', 'non_circular_global_no_candidates', 'rigid_wall_crossed']);
  });
});
