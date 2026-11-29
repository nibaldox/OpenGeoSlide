// M1 W3 (E18l §2, RM1-B-06, RM1-C-01, RM1-A-07 y RM1-C-02): las notas `joint_step` y `joint_tie` son avisos de la web con sus textos,
// llevan al panel de materiales y no cambian ningún caso publicado. Las pruebas no dependen del motor: el CLI de hoy no las emite.
import { describe, expect, it } from 'vitest';
import { issuesFromReport } from '../editor/app/diagnostics';
import { diagnosticsTargetFor } from '../editor/panels/DiagnosticsPanel';
import { loadCaseDoc } from '../report/fixtures';
import type { AnalysisReport, MethodReport, VerificationCheck } from './types';
import { describeWarning, ENGINE_WARNING_CODES, PENDING_E6_WARNING_CODES, warningPath } from './warnings';
import { checkRowFromResult, hasBlockingWarning } from '../ui/checkRow';

const JOINT_STEP_TEXT =
  'Una familia de juntas con A = B (escalón) gobierna parte de la base. Con un escalón, el FS puede cambiar varios por ciento con el número de dovelas, y no se acerca de forma monótona. Use A < B, o compare el FS con varias particiones (por ejemplo, 50, 100, 200, 400 y 800 dovelas).';
const JOINT_TIE_TEXT =
  'En parte de la base, dos familias de juntas forman el mismo ángulo con la base, y gobierna la primera de la lista aunque la otra tenga otra resistencia. El FS depende del orden de las familias: si una es más débil, revise cuál corresponde y compare el resultado con las familias en el otro orden.';

describe('joint_step y joint_tie: textos, severidad y ruta (E18l §2)', () => {
  it('joint_step es un aviso con el texto de E18l §2, y lleva a /materials', () => {
    expect(describeWarning('joint_step')).toEqual({ code: 'joint_step', severity: 'aviso', text: JOINT_STEP_TEXT });
    expect(warningPath('joint_step')).toBe('/materials');
  });

  it('joint_tie es un aviso con el texto de E18l §2, y lleva a /materials', () => {
    expect(describeWarning('joint_tie')).toEqual({ code: 'joint_tie', severity: 'aviso', text: JOINT_TIE_TEXT });
    expect(warningPath('joint_tie')).toBe('/materials');
  });

  it('están en la lista de códigos del motor y en la lista E6 (ya no son pendientes)', () => {
    expect(ENGINE_WARNING_CODES).toContain('joint_step');
    expect(ENGINE_WARNING_CODES).toContain('joint_tie');
    expect(PENDING_E6_WARNING_CODES as readonly string[]).not.toContain('joint_step');
    expect(PENDING_E6_WARNING_CODES as readonly string[]).not.toContain('joint_tie');
  });

  it('sin voseo, y sin la sugerencia de 100 dovelas en la nota', () => {
    for (const text of [JOINT_STEP_TEXT, JOINT_TIE_TEXT]) {
      expect(text).not.toMatch(/\b(usted|vos|podés|tenés|sabés|querés|considerá|indicá)\b/i);
    }
    expect(describeWarning('joint_step').text).not.toMatch(/100 dovelas o más/);
  });

  it('un resultado con joint_step lo muestra en Diagnósticos como aviso con su ruta a materiales', () => {
    const report: AnalysisReport = {
      engine: 'ogs-core 0.7.0',
      results: [rep({ warnings: ['joint_step', 'joint_tie'] })],
    };
    const issues = issuesFromReport(report);
    const step = issues.find((i) => i.code === 'joint_step');
    expect(step).toMatchObject({ source: 'engine', severity: 'aviso', path: '/materials' });
    expect(step?.text).toContain(JOINT_STEP_TEXT);
    expect(issues.find((i) => i.code === 'joint_tie')).toMatchObject({ severity: 'aviso', path: '/materials' });
  });

  it('la nota lleva al panel de materiales: al primer material con familias, en su primera familia (diagnosticsTargetFor)', () => {
    const doc = loadCaseDoc('V047a');
    const withJoints = { ...doc, materials: doc.materials.map((m, k) => (k === 0 ? { ...m, joints: [] } : m)) } as typeof doc;
    const issue = { code: 'joint_step', path: '/materials' };
    const target = diagnosticsTargetFor(issue, withJoints);
    // Sin familias en ningún material, el destino es el panel con el primer material (la regla general de `/materials`).
    expect(target).toMatchObject({ tab: 'materials', fieldPath: '/materials/0/name' });
    const fam = { dip: 35, dip_direction: 'right' as const, a: 5, b: 15, strength: { model: 'mohr_coulomb' as const, cohesion: 0, friction_angle: 30 } };
    const k = withJoints.materials.findIndex((m) => m.model === 'mohr_coulomb' || m.model === 'hoek_brown');
    const ok = { ...withJoints, materials: withJoints.materials.map((m, i) => (i === k ? { ...m, joints: [fam] } : m)) } as typeof doc;
    expect(diagnosticsTargetFor(issue, ok)).toEqual({
      tab: 'materials',
      selection: { kind: 'material', materialId: ok.materials[k]!.id },
      fieldPath: `/materials/${k}/joints/0/dip`,
    });
  });

  it('como aviso, la nota cambia la insignia de un caso que cumple: «Cumple, con aviso» (el caso publicado sin la nota sigue en «Cumple»)', () => {
    // Efecto de E18l §2 sobre la tabla de comprobación: un FS dentro de la tolerancia con joint_step es «Cumple, con aviso». Ningún caso
    // publicado de hoy emite la nota (ver el informe), así que esta prueba solo fija el efecto de la severidad.
    const check = { method: 'bishop', kind: 'fixed', published: 1, tolerance: 0.02 } as VerificationCheck;
    const clean = checkRowFromResult(check, rep({ fos: 1 }));
    expect(clean.ok).toBe(true);
    expect(hasBlockingWarning(clean)).toBe(false);
    const withNote = checkRowFromResult(check, rep({ fos: 1, warnings: ['joint_step'] }));
    expect(withNote.ok).toBe(true);
    expect(hasBlockingWarning(withNote)).toBe(true);
  });
});

function rep(o: Partial<MethodReport>): MethodReport {
  return {
    method: 'bishop',
    fos: 1.2,
    status: 'converged',
    iterations: 4,
    lambda: null,
    surface: { xc: 0, yc: 0, r: 5 },
    slices: [],
    search: null,
    warnings: [],
    ...o,
  } as MethodReport;
}
