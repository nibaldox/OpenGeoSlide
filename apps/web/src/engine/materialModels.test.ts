// Fuentes únicas de la web (F8.11, X42 §7): la lista de modelos de material, el predicado «ley no lineal» y la tabla de versiones. Además de
// probar sus valores, el test final busca en el código fuente (como `styles/no-hardcoded-colors.test.ts`) que ningún archivo vuelva a copiar la
// lista de modelos, el predicado ni la lista de versiones.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exampleKind } from '../editor/app/ExamplePicker';
import { MATERIAL_MODEL_OPTIONS, hasNonLinearStrength as hasNonLinearFromForms } from '../editor/panels/forms';
import { baseDoc, mat } from '../editor/state/testFixtures';
import { validateLocal } from '../editor/state/validateLocal';
import { MATERIAL_MODEL_LABEL as LABEL_FROM_MODULE } from './materialModels';
import { materialModelLabel } from '../render/scene';
import type { Material, MaterialModel, Model } from './types';
import {
  ENGINE_GATE_FROM,
  JOINT_MODELS,
  MATERIAL_MODELS,
  MATERIAL_MODEL_LABEL,
  MATERIAL_MODEL_MIN_VERSION,
  MATERIAL_MODEL_VALUES,
  OGS_V06,
  OGS_V07,
  OGS_V08,
  OGS_VERSIONS,
  hasNonLinearStrength,
  isJointModel,
  isKnownOgsVersion,
  isMaterialModel,
  isNonLinearModel,
  modelChoicesText,
  modelsIntroducedIn,
  modelsPresent,
  supportedVersionsText,
  unknownVersionMessage,
  versionAtLeast,
  versionGateMessage,
} from './materialModels';

const ALL_MODELS: MaterialModel[] = ['mohr_coulomb', 'undrained', 'hoek_brown', 'shansep', 'barton_bandis', 'shear_normal'];

describe('materialModels: la lista de modelos', () => {
  it('tiene los seis modelos, en el orden de la interfaz, con su rótulo y su versión mínima', () => {
    expect(MATERIAL_MODELS.map((m) => [m.value, m.label, m.minVersion, m.nonLinear])).toEqual([
      ['mohr_coulomb', 'Mohr-Coulomb', '0.1', false],
      ['undrained', 'No drenado (Su)', '0.3', false],
      ['hoek_brown', 'Hoek-Brown', '0.6', true],
      ['shansep', 'SHANSEP', '0.6', true],
      ['barton_bandis', 'Barton-Bandis', '0.8', true],
      ['shear_normal', 'Curva τ–σ′n', '0.8', true],
    ]);
    expect(MATERIAL_MODEL_VALUES).toEqual(ALL_MODELS);
    expect(new Set(MATERIAL_MODEL_VALUES).size).toBe(6);
  });

  it('el rótulo y la versión mínima salen de la misma lista (un Record por modelo, sin faltantes)', () => {
    expect(Object.keys(MATERIAL_MODEL_LABEL).sort()).toEqual([...ALL_MODELS].sort());
    expect(Object.keys(MATERIAL_MODEL_MIN_VERSION).sort()).toEqual([...ALL_MODELS].sort());
    expect(LABEL_FROM_MODULE).toBe(MATERIAL_MODEL_LABEL);
    for (const m of MATERIAL_MODELS) {
      expect(MATERIAL_MODEL_LABEL[m.value]).toBe(m.label);
      expect(MATERIAL_MODEL_MIN_VERSION[m.value]).toBe(m.minVersion);
      expect(isKnownOgsVersion(m.minVersion)).toBe(true);
    }
    // El rótulo del lienzo y del informe es el mismo (scene.ts lo importa de aquí).
    for (const m of ALL_MODELS) expect(materialModelLabel(m)).toBe(MATERIAL_MODEL_LABEL[m]);
    expect(materialModelLabel(undefined)).toBe('Mohr-Coulomb');
  });

  it('isMaterialModel e isJointModel', () => {
    for (const m of ALL_MODELS) expect(isMaterialModel(m)).toBe(true);
    for (const bad of ['otro', '', null, undefined, 3, {}]) expect(isMaterialModel(bad)).toBe(false);
    expect(JOINT_MODELS).toEqual(['mohr_coulomb', 'barton_bandis', 'shear_normal']);
    expect(isJointModel('barton_bandis')).toBe(true);
    expect(isJointModel('hoek_brown')).toBe(false);
    expect(isJointModel('undrained')).toBe(false);
  });

  it('los modelos de cada puerta son los de F8.1 (v0.3, v0.6 y v0.8)', () => {
    expect(modelsIntroducedIn('0.3').map((m) => m.value)).toEqual(['undrained']);
    expect(modelsIntroducedIn(OGS_V06).map((m) => m.value)).toEqual(['hoek_brown', 'shansep']);
    expect(modelsIntroducedIn(OGS_V08).map((m) => m.value)).toEqual(['barton_bandis', 'shear_normal']);
    expect(modelsIntroducedIn(OGS_V07)).toEqual([]);
  });

  it('modelChoicesText enumera los seis con su identificador, en el formato de siempre', () => {
    expect(modelChoicesText()).toBe(
      '«Mohr-Coulomb» (mohr_coulomb), «No drenado (Su)» (undrained), «Hoek-Brown» (hoek_brown), «SHANSEP» (shansep), «Barton-Bandis» (barton_bandis) o «Curva τ–σ′n» (shear_normal)',
    );
  });

  it('modelsPresent da los modelos en el orden de la lista, sin repetir; un modelo ausente es Mohr-Coulomb', () => {
    const ms = [{ model: 'shansep' }, { model: undefined }, { model: 'hoek_brown' }, { model: 'shansep' }] as Pick<Material, 'model'>[];
    expect(modelsPresent(ms)).toEqual(['mohr_coulomb', 'hoek_brown', 'shansep']);
    expect(modelsPresent([])).toEqual([]);
  });
});

describe('materialModels: el predicado «ley no lineal»', () => {
  it('incluye Hoek-Brown, SHANSEP, Barton-Bandis y la curva; no Mohr-Coulomb ni no drenado', () => {
    expect(ALL_MODELS.filter((m) => isNonLinearModel(m))).toEqual(['hoek_brown', 'shansep', 'barton_bandis', 'shear_normal']);
    expect(isNonLinearModel(undefined)).toBe(false);
    expect(isNonLinearModel(null)).toBe(false);
  });

  it('hasNonLinearStrength: una lista de materiales con al menos una ley no lineal', () => {
    expect(hasNonLinearStrength([])).toBe(false);
    expect(hasNonLinearStrength([{ model: 'mohr_coulomb' }, { model: 'undrained' }, { model: undefined }])).toBe(false);
    for (const m of ['hoek_brown', 'shansep', 'barton_bandis', 'shear_normal'] as const) {
      expect(hasNonLinearStrength([{ model: 'mohr_coulomb' }, { model: m }]), m).toBe(true);
    }
    // forms.ts lo reexporta con su nombre de siempre: es el mismo.
    expect(hasNonLinearFromForms).toBe(hasNonLinearStrength);
  });

  it('lo usan el rótulo de la leyenda, el tipo de caso de los ejemplos y las reglas de la grieta y del pilote', () => {
    const withModel = (model: MaterialModel): Model => ({ ...baseDoc(), materials: [{ ...mat('m1'), model }, mat('m2')] }) as Model;
    for (const m of ['hoek_brown', 'shansep', 'barton_bandis', 'shear_normal'] as const) {
      expect(exampleKind(withModel(m)), m).toBe('nonlinear');
    }
    expect(exampleKind(withModel('mohr_coulomb'))).not.toBe('nonlinear');
    expect(exampleKind(withModel('undrained'))).toBe('undrained');
    for (const m of ['barton_bandis', 'shear_normal'] as const) {
      const doc = { ...withModel(m), analysis: { ...baseDoc().analysis, tension_crack: { depth: 'auto' as const, water_fill: 0 } } };
      expect(validateLocal(doc).some((i) => i.path === '/analysis/tension_crack/depth'), m).toBe(true);
    }
  });
});

describe('materialModels: el selector sale de la lista única', () => {
  it('ofrece los seis modelos, en el orden de la lista, con Barton-Bandis y la curva (M1-1 W-A quitó el filtro)', () => {
    expect(MATERIAL_MODEL_OPTIONS.map((o) => o.value)).toEqual(MATERIAL_MODEL_VALUES);
    for (const o of MATERIAL_MODEL_OPTIONS) expect(o.label).toBe(MATERIAL_MODEL_LABEL[o.value]);
    const missing = MATERIAL_MODEL_VALUES.filter((v) => !MATERIAL_MODEL_OPTIONS.some((o) => o.value === v));
    expect(missing).toEqual([]);
  });

  it('la validación por modelo cubre los seis: ninguno lanza ni cae en las reglas de Mohr-Coulomb sin serlo', () => {
    for (const model of ALL_MODELS) {
      const doc = { ...baseDoc(), materials: [{ id: 'm1', name: 'm1', model, unit_weight: 20 } as Material, mat('m2')] };
      expect(() => validateLocal(doc), model).not.toThrow();
      const texts = validateLocal(doc).filter((i) => i.path?.startsWith('/materials/0/')).map((i) => i.path);
      // Solo Mohr-Coulomb pide cohesión y fricción.
      expect(texts.includes('/materials/0/cohesion'), model).toBe(model === 'mohr_coulomb');
      expect(texts.includes('/materials/0/friction_angle'), model).toBe(model === 'mohr_coulomb');
    }
  });
});

describe('materialModels: la tabla de versiones', () => {
  it('OGS_VERSIONS tiene las diez versiones, en orden, y la puerta del motor empieza en la 0.6', () => {
    expect([...OGS_VERSIONS]).toEqual(['0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '0.10']);
    expect(ENGINE_GATE_FROM).toBe('0.6');
    expect(versionAtLeast('0.8', '0.8')).toBe(true);
    expect(versionAtLeast('0.7', '0.8')).toBe(false);
    expect(versionAtLeast('0.9', '0.8')).toBe(true);
    expect(versionAtLeast('0.8', '0.9')).toBe(false);
    // F10.1: las versiones se comparan como el par de enteros (mayor, menor), no como texto ni como número.
    expect(versionAtLeast('0.10', '0.9')).toBe(true);
    expect(versionAtLeast('0.9', '0.10')).toBe(false);
    expect(versionAtLeast('0.10', '0.10')).toBe(true);
    expect(versionAtLeast('0.1', '0.10')).toBe(false);
    expect(versionAtLeast('0.10', '0.1')).toBe(true);
    expect(versionAtLeast('0.11', '0.10')).toBe(true);
    expect(versionAtLeast('0.10', '0.11' as never)).toBe(false);
    expect(versionAtLeast('x', '0.1')).toBe(false);
    expect('0.10' < '0.9').toBe(true); // el orden de texto NO es el de las versiones
    expect(isKnownOgsVersion('0.8')).toBe(true);
    expect(isKnownOgsVersion('0.9')).toBe(true);
    expect(isKnownOgsVersion('0.10')).toBe(true);
    expect(isKnownOgsVersion('0.11')).toBe(false);
    expect(isKnownOgsVersion('1.0')).toBe(false);
    expect(isKnownOgsVersion(0.8)).toBe(false);
  });

  it('el mensaje de versión desconocida enumera las diez, igual que el motor (F8.1, F9.1, F10.1)', () => {
    expect(unknownVersionMessage('1.0')).toBe('version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9" o "0.10", no "1.0"');
    expect(unknownVersionMessage(undefined)).toBe('version debe ser "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9" o "0.10", no "undefined"');
    expect(supportedVersionsText()).toBe('0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9 y 0.10');
  });

  it('el mensaje de la puerta es el del motor', () => {
    expect(versionGateMessage('materials[2].model = "barton_bandis"', '0.8')).toBe('materials[2].model = "barton_bandis" requiere version "0.8"');
    expect(versionGateMessage('analysis.strength_state', '0.8')).toBe('analysis.strength_state requiere version "0.8"');
    expect(versionGateMessage('analysis.probabilistic', '0.9')).toBe('analysis.probabilistic requiere version "0.9"');
  });
});

// ───────────────────────── Ninguna copia de las listas en el código fuente ─────────────────────────

const SRC = fileURLToPath(new URL('..', import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'wasm' || e.name === 'fixtures' ? [] : walk(path);
    return /\.(ts|tsx)$/.test(e.name) ? [path] : [];
  });
}

const isTestOrFixture = (rel: string): boolean => /\.test\.tsx?$/.test(rel) || /(^|\/)(fixtures|testFixtures)\.ts$/.test(rel);

/** Quita los comentarios (`//` y `/* … *\/`) conservando los saltos de línea, para que los números de línea no cambien. */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((line) => line.replace(/(^|[^:'"`\\])\/\/.*$/, '$1'))
    .join('\n');
}

/** Archivos que pueden nombrar varios modelos juntos: la fuente única y el tipo (`MaterialModel`, `SliceStrength`, `JointModel`). */
const MODEL_LIST_OWNERS = new Set(['engine/materialModels.ts', 'engine/types.ts']);
/**
 * Excepciones, cada una con su razón. Son lógica propia de cada modelo (qué campos del formulario cargar, qué conservar al cambiar de
 * modelo), no la lista de modelos ni el predicado «ley no lineal»; W-A reescribe esas funciones junto con el panel (F8.11).
 */
const ALLOWED_SNIPPETS: { file: string; snippet: string; why: string }[] = [
  { file: 'editor/panels/forms.ts', snippet: "m.model === 'hoek_brown' || m.model === 'shansep'", why: 'materialToForm: carga los campos propios de HB y de SHANSEP (W-A)' },
  { file: 'editor/panels/forms.ts', snippet: "model === 'hoek_brown' || model === 'shansep'", why: 'switchMaterialModel: al pasar a HB o SHANSEP solo se conserva lo común (W-A)' },
  // M1-1 W-A: `planModelChange` (MaterialsPanel.tsx) ya no nombra modelos; decide por la validez del material convertido.
];

const MODEL = ALL_MODELS.join('|');
/**
 * Dos modelos distintos nombrados con comillas y unidos solo por comas, `|`, `||`, `&&`, `===`, `!==` o llamadas: es una lista de modelos
 * (`'a', 'b'`, `'a' | 'b'`) o el predicado (`m.model === 'a' || m.model === 'b'`, `x.has('a') || x.has('b')`). No cruza `?`, `:`, `;`, `{` ni `[`.
 */
const PAIR = new RegExp(`(['"])(${MODEL})\\1[\\s,|&=!.()\\w]{0,48}?(['"])(${MODEL})\\3`, 'g');

describe('ningún archivo de apps/web/src repite la lista de modelos ni el predicado (F8.11)', () => {
  const files = walk(SRC)
    .map((f) => relative(SRC, f).split(sep).join('/'))
    .filter((rel) => !isTestOrFixture(rel));

  it('revisa los archivos esperados (no está vacío)', () => {
    expect(files.length).toBeGreaterThan(50);
    for (const f of ['engine/materialModels.ts', 'engine/types.ts', 'render/scene.ts', 'report/content.ts', 'editor/panels/forms.ts', 'editor/state/validateLocal.ts', 'editor/app/ExamplePicker.tsx', 'editor/app/shellModel.ts', 'editor/panels/MaterialsPanel.tsx', 'io/ogsJson.ts']) {
      expect(files, f).toContain(f);
    }
  });

  it('el detector reconoce las formas que se copiaban antes', () => {
    const bad = [
      "m.model === 'hoek_brown' || m.model === 'shansep'",
      "models.has('hoek_brown') || models.has('shansep')",
      "m.model !== 'hoek_brown' && m.model !== 'shansep'",
      "(['mohr_coulomb', 'undrained', 'hoek_brown', 'shansep'] as const)",
      "type M = 'mohr_coulomb' | 'undrained'",
      "['barton_bandis', 'shear_normal']",
      "'hoek_brown',\n  'shansep'",
    ];
    for (const text of bad) expect(text.match(PAIR), text).not.toBeNull();
    const ok = [
      "if (model === 'hoek_brown') return a;\n  if (model === 'shansep') return b;",
      "case 'hoek_brown':\n  case 'shansep':",
      "m.model === 'hoek_brown' ? [...old, 'shansep' as const] : []",
      "{ value: 'mohr_coulomb', label: 'Mohr-Coulomb' }",
    ];
    for (const text of ok) expect(text.match(PAIR), text).toBeNull();
  });

  it('ninguna lista de modelos ni predicado «ley no lineal» fuera de materialModels.ts (y types.ts, que define el tipo)', () => {
    const offenders: string[] = [];
    for (const rel of files) {
      if (MODEL_LIST_OWNERS.has(rel)) continue;
      const text = stripComments(readFileSync(join(SRC, rel), 'utf8'));
      for (const m of text.matchAll(PAIR)) {
        if (m[2] === m[4]) continue; // el mismo modelo dos veces no es una lista
        const line = text.slice(0, m.index).split('\n').length;
        const lineText = text.split('\n')[line - 1] ?? '';
        if (ALLOWED_SNIPPETS.some((a) => a.file === rel && lineText.includes(a.snippet))) continue;
        offenders.push(`${rel}:${line}: ${m[0].replace(/\s+/g, ' ')}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('las excepciones siguen existiendo (si W-A reescribe esas funciones, hay que quitarlas de la lista)', () => {
    for (const a of ALLOWED_SNIPPETS) {
      expect(stripComments(readFileSync(join(SRC, a.file), 'utf8')).includes(a.snippet), `${a.file}: ${a.why}`).toBe(true);
    }
  });

  it('el predicado y el rótulo de modelos se definen una sola vez', () => {
    const defs = { predicate: [] as string[], labels: [] as string[] };
    for (const rel of files) {
      const text = stripComments(readFileSync(join(SRC, rel), 'utf8'));
      // Una definición, no un uso: `function …`, o un `const` que recorre la lista de materiales con `.some(` (el alias local de antes).
      if (/\bfunction\s+(?:hasNonLinearStrength|hasF3bMaterials|isNonLinearModel)\b|\bconst\s+hasF3bMaterials\s*=[^;]*\.some\(/.test(text)) defs.predicate.push(rel);
      if (/\bMATERIAL_MODEL_LABEL\s*(?::[^=]+)?=/.test(text)) defs.labels.push(rel);
    }
    expect(defs.predicate).toEqual(['engine/materialModels.ts']);
    expect(defs.labels).toEqual(['engine/materialModels.ts']);
  });

  it('la lista de versiones ("0.1", "0.2", …) y el mensaje de versión desconocida viven solo en materialModels.ts', () => {
    const LIST = /['"]0\.1['"]\s*,\s*['"]?0\.2|\b0\.1,\s*0\.2,\s*0\.3|['"]0\.2['"]\s*,\s*['"]0\.3['"]/;
    const offenders: string[] = [];
    for (const rel of files) {
      if (MODEL_LIST_OWNERS.has(rel)) continue; // types.ts: la unión `Model['version']`, atada por tipo a OGS_VERSIONS
      const text = stripComments(readFileSync(join(SRC, rel), 'utf8'));
      const line = text.split('\n').findIndex((l) => LIST.test(l));
      if (line >= 0) offenders.push(`${rel}:${line + 1}`);
    }
    expect(offenders).toEqual([]);
  });
});
