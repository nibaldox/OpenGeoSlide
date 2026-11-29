// E18q §4 bis: la identidad cubre lo que no cambió; lo nuevo (la figura con la regla anterior, el encabezado repetido y el pie) se cubre con sus pruebas.
// M1-0W · Identidad de la web con el formato 0.8 (resistencia de roca y discontinuidades):
//
//   cd apps/web && OGS_BIN=$TMPDIR/m1-base/ogs node src/report/identity.v08.mjs | tail -3
//   (con el motor nuevo: OGS_V08_ENGINE=1 OGS_BIN=<ogs con la 0.8> node src/report/identity.v08.mjs)
//
// 1. Un modelo sin campos v0.8 produce lo mismo que la v0.6.0: la carga del JSON, los avisos, el informe, los CSV y el PDF de los modelos de
//    `SAMPLES` (los mismos de `identity.v07.mjs`: v0.5 y anteriores más V001-nc, que es v0.6 con `non_circular`) son byte a byte los del árbol
//    `BASE_REF` (por defecto `v0.6.0`, F8.1 y F8.11). Es el mismo camino que `identity.f3b.mjs` e `identity.v07.mjs`: cada modelo se calcula una vez
//    con el motor real (`OGS_BIN`, el de la v0.6.0) y el mismo informe alimenta los dos árboles.
// 2. Variante `@0.8` (F8.1): el mismo modelo con su `"version"` cambiada a `"0.8"` da la misma salida que el original en el árbol actual, byte a
//    byte, con la huella del archivo original (la base corre con la versión original, porque no abre la «0.8»). La web guarda la versión mínima,
//    así que el archivo guardado vuelve a la versión del original.
// 3. Sin motor: un documento v0.7 con `global` y uno v0.8 con todos los campos nuevos (Barton-Bandis, curva, moduladora, las cuatro familias de
//    juntas con las tres leyes, la residual y el estado de resistencia) se abren, se guardan y se vuelven a abrir sin cambios (los mismos bytes y el
//    mismo documento), con su versión mínima y las claves en el orden canónico; al quitar los campos nuevos, el guardado vuelve a la versión anterior.
//    Un campo v0.8 en un archivo 0.7 da el error de la puerta con el mensaje del motor.
// 4. Con `OGS_V08_ENGINE` definido y un `OGS_BIN` que conozca la 0.8: el motor acepta el archivo que guarda la web, `isAnalysisReport` lo da por
//    válido y el camino completo (informe, CSV, PDF) corre con la salida real. Sin esa variable se informa «PENDIENTE (OGS_V08_ENGINE)»: el motor
//    de referencia (v0.6.0) no lee la 0.8 y a él no se le envía ningún modelo v0.8.
//
// Sale con código distinto de 0 si algo difiere o no se puede comparar.
import { createServer } from 'vite';
import { readFile, writeFile, mkdir, rm, symlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(process.cwd()); // apps/web
const repo = resolve(root, '../..');
const bin = process.env.OGS_BIN;
const baseRef = process.env.BASE_REF ?? 'v0.6.0';
if (!bin) throw Error('Indique OGS_BIN (el binario ogs del árbol actual)');
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
const baseSha = git('rev-parse', '--verify', `${baseRef}^{commit}`);
const out = resolve(process.env.TMPDIR ?? '.', 'm1-0w-identity');
await mkdir(out, { recursive: true });

let baseWeb;
if (process.env.BASE_WORKTREE) {
  const head = execFileSync('git', ['-C', process.env.BASE_WORKTREE, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (head !== baseSha) throw Error(`BASE_WORKTREE está en ${head.slice(0, 7)} y ${baseRef} es ${baseSha.slice(0, 7)}`);
  baseWeb = resolve(process.env.BASE_WORKTREE, 'apps/web');
} else {
  const dir = resolve(out, `base-${baseRef.replace(/[^A-Za-z0-9._-]/g, '_')}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const tar = execFileSync('git', ['-C', repo, 'archive', baseRef, 'apps/web'], { maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  baseWeb = resolve(dir, 'apps/web');
  await symlink(resolve(root, 'node_modules'), resolve(baseWeb, 'node_modules'));
}
console.log(`Base: ${baseRef} (${baseSha.slice(0, 7)}) en ${baseWeb}`);
console.log(`Actual: ${git('rev-parse', '--short=7', 'HEAD')} en ${root}`);

const servers = [];
async function modules(web) {
  const s = await createServer({
    root: web, configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', ssr: { noExternal: ['papaparse'] },
    plugins: [{ name: 'papaparse-cjs-interop', enforce: 'pre', resolveId(id) { if (id === 'papaparse') return '\0f3b-papa'; }, load(id) { if (id === '\0f3b-papa') return `import { createRequire } from 'node:module'; const papa = createRequire(${JSON.stringify(resolve(root, 'package.json'))})('papaparse'); export const parse = papa.parse; export const unparse = papa.unparse;`; } }],
  });
  servers.push(s);
  const load = (p) => s.ssrLoadModule(resolve(web, `src/${p}`));
  return {
    content: await load('report/content.ts'), csv: await load('io/csv.ts'), reportInput: await load('editor/app/reportInput.ts'), pdf: await load('report/pdf.ts'),
    json: await load('io/ogsJson.ts'), diagnostics: await load('editor/app/diagnostics.ts'), runner: await load('analysis/runner.ts'), load,
  };
}

const RealDate = Date;
const FIXED = '2026-11-27T12:00:00.000Z';
async function frozen(fn) {
  const T = new RealDate(FIXED).getTime();
  const realRandom = Math.random; let seed = 12345;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
  Math.random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296; // jsPDF saca el /ID de Math.random
  try { return await fn(); } finally { globalThis.Date = RealDate; Math.random = realRandom; }
}
const sha = (s) => createHash('sha256').update(s).digest('hex');
const loadFont = async (f) => new Uint8Array(await readFile(resolve(repo, 'apps/web/public/fonts', f)));

// [nombre, ruta, ¿anidado en {model, checks}?, mutación]: los cinco de la verificación independiente de R15 más el ejemplo sin cambios.
// Los mismos modelos de `identity.v07.mjs` (el último es el v0.6 con `non_circular`, sin `global`).
const SAMPLES = [
  ['ejemplo', 'examples/acads1a.ogs.json', false, () => {}],
  ['grieta', 'examples/acads1a.ogs.json', false, (m) => { m.version = '0.5'; m.analysis.tension_crack = { depth: 1, water_fill: 0 }; }],
  ['refuerzos', 'verification/cases/V010.json', true, (m) => { m.version = '0.5'; m.analysis.tension_crack = { depth: 1, water_fill: 0 }; }],
  ['agua_embalsada', 'verification/differential/cases_f3g/D28.ogs.json', false, () => {}],
  ['polilinea_fija', 'verification/differential/cases_f3/D17.ogs.json', false, () => {}],
  ['no_circular_v06', 'verification/cases/V001-nc.json', true, () => {}],
];

const normalize = (b) => Buffer.from(b).toString('latin1').replace(/\/CreationDate \(D:[^)]+\)/g, '/CreationDate (D:FIXED)').replace(/\/ID \[\s*<[0-9a-fA-F]+>\s*<[0-9a-fA-F]+>\s*\]/g, '/ID [<FIXED> <FIXED>]');

/** Todo lo que produce un árbol para un modelo, con el camino completo de la aplicación. */
async function pipeline(m, { jsonText, report, caseChecks, hashText = jsonText, previous = false }) {
  const opened = m.json.openOgsJson(jsonText);
  const doc = opened.doc;
  const run = { revision: 1, doc, json: jsonText, sha256: sha(hashText), report, elapsedMs: 10, checkedAt: FIXED };
  const input = m.reportInput.buildReportInput(run, new RealDate(FIXED));
  input.checks = caseChecks.map((c) => {
    const r = report.results.find((x) => x.method === c.method);
    const ev = m.runner.evaluateCheck(c, m.runner.convergedFos(r));
    return { method: c.method, published: c.published, fos: ev.fos, ok: ev.ok };
  });
  const pdfOf = (compress, previousRules = false) => frozen(async () => Buffer.from(await (await m.pdf.buildReportPdfWith(input, { loadFont, compress, previousRules })).arrayBuffer()));
  return {
    opened: JSON.stringify(opened),
    saved: m.json.saveOgsJson(doc),
    input: JSON.stringify(input),
    diagnostics: JSON.stringify(m.diagnostics.issuesFromReport(report)),
    structured: JSON.stringify(m.content.buildReportContent(input)),
    // E18q §4: el informe con la regla anterior a RCM-B-06 (la figura del primer método convergido); solo si `previous`.
    structuredPrev: previous ? JSON.stringify(m.content.buildReportContent(input, { previousRules: true })) : null,
    csv: m.csv.resultsToCsv(report.results, { units: doc.units }),
    modelCsv: m.csv.modelToCsv(doc, { units: doc.units }),
    exportable: JSON.stringify(m.reportInput.exportAvailability(run, true)),
    slicesCsv: m.reportInput.slicesCsv(run),
    surface: m.reportInput.surfaceCoordsCsv(report.results, doc.units),
    forces: m.reportInput.reinforcementForcesCsv({ report, doc }),
    pdf: await pdfOf(false),
    pdfZ: await pdfOf(true),
    // E18o §2: el árbol actual con las reglas anteriores (sin repetir encabezados ni abreviar el pie); solo si `previous`.
    pdfPrev: previous ? await pdfOf(false, true) : null,
    pdfZPrev: previous ? await pdfOf(true, true) : null,
  };
}

let bytesEqual;
let e18nDecision; // E18o §2: decisión de la excepción E18n (identityE18n.ts), cargada desde el árbol actual.
let excepcionesResumen;
let failures = 0;
let excepted = 0;
let exceptedE18n = 0; // E18n: excepciones del PDF (RM1-B-05, RM1-B-03); cuentan también en `excepted`.
// CM-W3A · E17f §2 (RCM-B-06): el informe dibuja la superficie del método que rige (el primero de `fsMinimum(report).methods` con dovelas), como el
// lienzo y el HUD, y no la del primer método convergido del arreglo. Con varios métodos y el mínimo en otro que el primero, cambian `structured` (el
// dibujo y su leyenda) y el PDF frente a v0.4.0 / b75f38a: es una excepción declarada, y solo vale donde la causa existe (el primero convergido no es el
// que rige). Comprobado: con la regla anterior de `primaryResult` los dos guiones dan 0 diferencias, así que no hay otra causa.
let figureCause = null;
const figureException = (now, report) => {
  const first = report.results.find((r) => r.status === 'converged' && r.slices.length > 0);
  const governing = now.content.primaryResult(report.results);
  return first && governing && first.method !== governing.method ? `la figura dibuja ${governing.method} (FS ${governing.fos}), el método que rige, y no ${first.method} (FS ${first.fos}), el primer convergido` : null;
};
// E18n (RM1-B-05 y RM1-B-03, E18o §2): la excepción de un PDF (`e18n`) exige que el árbol actual con las reglas anteriores sea igual, byte a byte, a la base (identityE18n.ts); el texto solo nombra la causa. Tiene prioridad sobre la de la figura.
const line = (name, key, equal, a, b, extra = '', e18n = null, figureOk = false) => {
  const figure = !equal && !e18n && figureOk;
  const label = equal ? 'IGUAL' : e18n ? `EXCEPCIÓN E18n (${e18n.join('; ')})` : figure ? 'EXCEPCIÓN E17f §2 (RCM-B-06: ' + figureCause + ')' : 'DIFERENTE';
  console.log(`${name} ${key}: ${label} sha256=${sha(a).slice(0, 16)}/${sha(b).slice(0, 16)}${extra}`);
  if (!equal && e18n) {
    excepted += 1;
    exceptedE18n += 1;
  } else if (figure) excepted += 1;
  else if (!equal) failures += 1;
};

try {
  const old = await modules(baseWeb);
  const now = await modules(root);
  ({ bytesEqual, e18nDecision, excepcionesResumen } = await now.load('report/identityE18n.ts'));
  for (const [name, path, nested, mutate] of SAMPLES) {
    const raw = JSON.parse(await readFile(resolve(repo, path), 'utf8'));
    const model = nested ? raw.model : raw;
    mutate(model);
    const jsonText = JSON.stringify(model);
    const modelPath = resolve(out, `${name}.ogs.json`);
    await writeFile(modelPath, jsonText);
    const report = JSON.parse(execFileSync(bin, ['analyze', modelPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
    if (!report.results.some((r) => r.status === 'converged')) throw Error(`${name}: ningún método convergió`);
    const withWarnings = report.results.filter((r) => r.warnings.length > 0).length;
    const caseChecks = nested ? raw.checks ?? [] : [];
    // Calentamiento: la primera construcción de cada módulo consume un número de `Math.random()` distinto del de las siguientes (inicialización
    // perezosa de jsPDF y de las fuentes), lo que solo desplaza el /ID; se descarta para comparar bytes en igualdad de condiciones.
    for (const m of [old, now]) {
      const inp = m.reportInput.buildReportInput({ revision: 1, doc: m.json.openOgsJson(jsonText).doc, json: jsonText, sha256: sha(jsonText), report, elapsedMs: 10, checkedAt: FIXED }, new RealDate(FIXED));
      await frozen(async () => (await m.pdf.buildReportPdfWith(inp, { loadFont, compress: false })).arrayBuffer());
    }
    const a = await pipeline(old, { jsonText, report, caseChecks });
    const b = await pipeline(now, { jsonText, report, caseChecks, previous: true });
    figureCause = figureException(now, report);
    console.log(`== ${name}: ${report.results.length} métodos, ${withWarnings} con avisos, ${caseChecks.length} comprobaciones, versión ${model.version}`);
    // E18q §4: la excepción de la figura vale solo si la regla anterior (informe y PDF) es igual a la base y la figura cambia el informe.
    const figOk = figureCause !== null && a.structured === b.structuredPrev && b.structured !== b.structuredPrev;
    for (const k of ['opened', 'saved', 'input', 'diagnostics', 'structured', 'csv', 'modelCsv', 'exportable', 'slicesCsv', 'surface', 'forces']) line(name, k, a[k] === b[k], a[k], b[k], '', null, k === 'structured' && figOk);
    for (const k of ['pdf', 'pdfZ']) {
      const rawEq = a[k].equals(b[k]);
      const norm = normalize(a[k]) === normalize(b[k]);
      const prevPdf = b[k === 'pdf' ? 'pdfPrev' : 'pdfZPrev'];
      const e18n = rawEq ? null : e18nDecision(a[k], b[k], prevPdf, JSON.parse(b.structured));
      const figure = figOk && !rawEq && bytesEqual(a[k], prevPdf);
      line(name, `PDF ${k === 'pdf' ? 'sin comprimir' : 'comprimido'} (reloj y azar fijos)`, rawEq, a[k], b[k], `; con metadatos normalizados ${norm ? 'IGUAL' : 'DIFERENTE'}; ${a[k].length}/${b[k].length} bytes`, e18n, figure);
    }
    // F8.1, variante `@0.8`: el mismo modelo con la versión cambiada a «0.8». La base no la abre (rechaza la 0.8), así que se compara el árbol actual
    // consigo mismo: la salida es la misma, byte a byte, y el archivo que se guarda vuelve a la versión del original. El informe es el del original
    // (el motor de referencia corre con la versión original) y la huella del archivo también, para que no cambie el informe.
    const at08 = JSON.stringify({ ...model, version: '0.8' });
    const c = await pipeline(now, { jsonText: at08, report, caseChecks, hashText: jsonText });
    // La única diferencia posible en `opened` es la nota «el archivo usa el formato 0.1» (`io.version_upgraded`), que depende de la versión declarada.
    const withoutUpgradeNote = (t) => JSON.stringify({ ...JSON.parse(t), issues: JSON.parse(t).issues.filter((x) => x.code !== 'io.version_upgraded') });
    for (const k of ['opened', 'saved', 'input', 'diagnostics', 'structured', 'csv', 'modelCsv', 'exportable', 'slicesCsv', 'surface', 'forces']) {
      const [x, y] = k === 'opened' ? [withoutUpgradeNote(b[k]), withoutUpgradeNote(c[k])] : [b[k], c[k]];
      line(`${name}@0.8`, k === 'opened' ? 'opened (sin la nota del formato 0.1)' : k, x === y, x, y);
    }
    for (const k of ['pdf', 'pdfZ']) line(`${name}@0.8`, `PDF ${k === 'pdf' ? 'sin comprimir' : 'comprimido'}`, b[k].equals(c[k]), b[k], c[k], `; ${b[k].length}/${c[k].length} bytes`);
    line(`${name}@0.8`, 'la versión guardada es la del original', JSON.parse(c.saved).version === JSON.parse(b.saved).version, JSON.parse(c.saved).version, JSON.parse(b.saved).version);
  }

  figureCause = null; // la excepción de la figura solo vale para los `SAMPLES` de arriba
  const base = JSON.parse(await readFile(resolve(repo, 'verification/cases/V001-nc.json'), 'utf8')).model;

  // Ida y vuelta sin motor: abrir → guardar → abrir → guardar da los mismos bytes y el mismo documento, con la versión y el orden de claves esperados.
  const roundTrip = (name, model, expectVersion, keysCheck = () => true) => {
    const text = JSON.stringify(model);
    const a = now.json.openOgsJson(text);
    const okOpen = a.doc !== null && a.issues.every((x) => x.severity !== 'error') && a.doc.version === expectVersion;
    const s1 = okOpen ? now.json.saveOgsJson(a.doc) : '';
    const b2 = okOpen ? now.json.openOgsJson(s1) : { doc: null };
    const s2 = b2.doc ? now.json.saveOgsJson(b2.doc) : '';
    const saved = okOpen ? JSON.parse(s1) : null;
    line(name, 'abrir→guardar→abrir→guardar', okOpen && s1 === s2 && JSON.stringify(a.doc) === JSON.stringify(b2.doc) && saved.version === expectVersion && keysCheck(saved), s1, s2, `; versión ${saved?.version}`);
  };

  // F7.1 (sigue vigente): un modelo v0.7 con `global`. Va solo contra sí mismo: la v0.6.0 no abre la 0.7.
  const withGlobal = (g) => ({ ...base, version: '0.7', analysis: { ...base.analysis, search: { ...base.analysis.search, non_circular: { ...base.analysis.search.non_circular, global: g } } } });
  roundTrip('v07_global_vacio', withGlobal({}), '0.7', (j) => Object.keys(j.analysis.search.non_circular.global).length === 0);
  roundTrip('v07_global_completo', withGlobal({ polish: false, seed: 9007199254740991, generated: 2000, algorithm: 'annealing' }), '0.7', (j) => Object.keys(j.analysis.search.non_circular.global).join() === 'algorithm,generated,seed,polish');
  {
    const a = now.json.openOgsJson(JSON.stringify(withGlobal({})));
    const removed = { ...a.doc, analysis: { ...a.doc.analysis, search: { ...a.doc.analysis.search, non_circular: {} } } };
    const sv = JSON.parse(now.json.saveOgsJson(removed));
    line('v07_global_quitado', 'la versión guardada vuelve a 0.6', sv.version === '0.6' && !('global' in sv.analysis.search.non_circular), JSON.stringify(sv.version), '"0.6"');
  }

  // F8.2 a F8.6: un modelo v0.8 con todos los campos nuevos (materiales con Barton-Bandis, curva, moduladora, juntas y residual).
  const v08Materials = [
    { id: 'roca', name: 'Roca con juntas', model: 'mohr_coulomb', unit_weight: 25, cohesion: 80, friction_angle: 40, joints: [
      { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } },
      { dip: 55, dip_direction: 'left', a: 5, b: 15, strength: { model: 'shear_normal', strength_curve: [[0, 0], [50, 30], [500, 260]] } },
      { dip: 70, dip_direction: 'left', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 30, residual: { cohesion: 0, friction_angle: 24 } } },
      { dip: 0, dip_direction: 'right', a: 0, b: 90, strength: { model: 'mohr_coulomb', cohesion: 2, friction_angle: 20 } } ] },
    { id: 'macizo', name: 'Macizo', model: 'hoek_brown', unit_weight: 26, ucs: 60000, gsi: 55, mi: 12, disturbance: 0.7, joints: [{ dip: 30, dip_direction: 'left', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 28 } }] },
    { id: 'estrato', name: 'Estratificación', model: 'barton_bandis', unit_weight: 26, phi_r: 28, jrc: 8, jcs: 50000 },
    { id: 'arcilla', name: 'Arcilla', model: 'shear_normal', unit_weight: 20, ru: 0.3, strength_curve: [[0, 0], [1, 1.4], [10, 8.8334], [100, 55.735], [1000, 351.66]] },
    { id: 'lutita', name: 'Lutita', model: 'undrained', unit_weight: 20, undrained_strength: 40, anisotropy: [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]] },
    { id: 'residual', name: 'Con residual', model: 'mohr_coulomb', unit_weight: 22, cohesion: 20, friction_angle: 30, residual: { cohesion: 5, friction_angle: 22 } },
  ];
  const v08Model = { ...base, version: '0.8', materials: [...base.materials, ...v08Materials], analysis: { ...base.analysis, strength_state: 'residual' } };
  roundTrip('v08_todos_los_campos', v08Model, '0.8', (j) => j.materials.length === base.materials.length + 6 && j.analysis.strength_state === 'residual' && j.materials.at(-6).joints.length === 4);
  for (const [name, material] of [['barton_bandis', v08Materials[2]], ['curva', v08Materials[3]], ['moduladora', v08Materials[4]], ['residual', v08Materials[5]], ['juntas', v08Materials[0]]]) {
    roundTrip(`v08_${name}`, { ...base, version: '0.8', materials: [...base.materials, material] }, '0.8');
  }
  roundTrip('v08_estado_de_resistencia', { ...base, version: '0.8', analysis: { ...base.analysis, strength_state: 'peak' } }, '0.8', (j) => j.analysis.strength_state === 'peak');
  {
    // Sin campos nuevos la versión guardada no sube: el mismo V001-nc declarado 0.8 se guarda como lo que es (0.6).
    const sv = JSON.parse(now.json.saveOgsJson(now.json.openOgsJson(JSON.stringify({ ...base, version: '0.8' })).doc));
    line('v08_sin_campos_nuevos', 'la versión guardada es la mínima (0.6)', sv.version === '0.6', JSON.stringify(sv.version), '"0.6"');
    // Al quitar los campos nuevos de un documento 0.8, el guardado vuelve a la versión anterior.
    const doc = now.json.openOgsJson(JSON.stringify(v08Model)).doc;
    const stripped = { ...doc, materials: base.materials, regions: base.regions, analysis: { ...doc.analysis, strength_state: undefined } };
    const back = JSON.parse(now.json.saveOgsJson(stripped)).version;
    line('v08_quitados', 'la versión guardada vuelve a 0.6', back === '0.6', JSON.stringify(back), '"0.6"');
    // La puerta: un campo v0.8 en un archivo 0.7, con el mensaje exacto del motor.
    const gate = (m, field) => {
      const r = now.json.openOgsJson(JSON.stringify({ ...m, version: '0.7' }));
      const msg = r.issues.find((x) => x.code === 'io.version_fields')?.text;
      line('v08_puerta_en_0.7', field, r.doc === null && msg === `${field} requiere version "0.8"`, String(msg), `${field} requiere version "0.8"`);
    };
    gate({ ...base, materials: [...base.materials, v08Materials[2]] }, `materials[${base.materials.length}].model = "barton_bandis"`);
    gate({ ...base, analysis: { ...base.analysis, strength_state: 'residual' } }, 'analysis.strength_state');
    gate({ ...base, materials: [{ ...base.materials[0], anisotropy: [[-90, 1], [90, 1]] }, ...base.materials.slice(1)] }, 'materials[0].anisotropy');
  }

  // Con el motor nuevo (M1-0E): el archivo que guarda la web lo acepta el motor y el camino completo corre con su salida.
  if (process.env.OGS_V08_ENGINE === undefined) {
    console.log('PENDIENTE (OGS_V08_ENGINE): el motor de referencia (v0.6.0) no lee la 0.8; faltan el motor con las leyes nuevas y el camino completo (informe, CSV, PDF) con su salida');
  } else {
    const validate = await now.load('engine/validate.ts');
    // M1-1 W-B: un modelo v0.8 de cada capacidad (el material de V001-nc, `soil`, cambia o gana el campo nuevo) con su informe, CSV de dovelas y PDF.
    // Sus huellas quedan impresas como base de M1 (las compara una corrida posterior con el mismo motor); aquí se comprueba lo que no depende del motor:
    // el informe es válido, el contenido trae las tablas nuevas y el CSV de dovelas trae las columnas de v0.8 cuando la salida trae entradas nuevas.
    const soil = base.materials[0];
    const withSoil = (extra, analysis = {}) => ({ ...base, version: '0.8', materials: [{ ...soil, ...extra }, ...base.materials.slice(1)], analysis: { ...base.analysis, ...analysis } });
    const only = (material, analysis = {}) => ({ ...base, version: '0.8', materials: [{ id: soil.id, name: soil.name, unit_weight: soil.unit_weight, ...material }, ...base.materials.slice(1)], analysis: { ...base.analysis, ...analysis } });
    const cases = [
      ['barton_bandis', only({ model: 'barton_bandis', phi_r: 28, jrc: 8, jcs: 50000 }), { table: 'Materiales Barton-Bandis', loop: true }],
      ['curva', only({ model: 'shear_normal', strength_curve: [[0, 0], [10, 8.8334], [100, 55.735], [1000, 351.66]] }), { table: 'Curva τ–σ′n del material soil', loop: true }],
      ['moduladora', withSoil({ anisotropy: [[-90, 1], [10, 1], [25, 0.6], [45, 0.6], [60, 1], [90, 1]] }), { table: 'Moduladora de la resistencia del material soil', factor: true }],
      ['juntas', withSoil({ joints: [{ dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 10 } }] }), { table: 'Juntas' }],
      ['juntas_barton_bandis', withSoil({ joints: [{ dip: 35, dip_direction: 'left', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } }] }), { table: 'Juntas', loop: true }],
      ['residual', withSoil({ residual: { cohesion: 10, friction_angle: 10 } }, { strength_state: 'residual' }), { table: 'Resistencia residual', state: 'Residual' }],
      ['estado_pico', { ...base, version: '0.8', analysis: { ...base.analysis, strength_state: 'peak' } }, { state: 'Pico' }],
    ];
    for (const [name, model, expect] of cases) {
      const text = now.json.saveOgsJson(now.json.openOgsJson(JSON.stringify(model)).doc);
      const modelPath = resolve(out, `v08_${name}.ogs.json`);
      await writeFile(modelPath, text);
      const report = JSON.parse(execFileSync(bin, ['analyze', modelPath], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
      const fos = JSON.stringify(report.results.map((r) => r.fos));
      line(`motor_v08_${name}`, 'informe válido', validate.isAnalysisReport(report), fos, fos);
      const c = await pipeline(now, { jsonText: text, report, caseChecks: [] });
      line(`motor_v08_${name}`, 'CSV y PDF generados', c.csv.length > 0 && c.pdf.length > 1000, c.csv, c.csv, `; ${c.pdf.length} bytes`);
      const content = c.structured;
      if (expect.table) line(`motor_v08_${name}`, `el informe trae «${expect.table}»`, content.includes(expect.table), expect.table, expect.table);
      if (expect.state) line(`motor_v08_${name}`, `el encabezado dice «${expect.state}»`, content.includes(`\"Estado de resistencia\",\"${expect.state}\"`), expect.state, expect.state);
      const header = c.slicesCsv.split('\r\n')[0];
      const hasNew = report.results.some((r) => (r.strength?.slices ?? []).some((s) => ['barton_bandis', 'shear_normal', 'joint', 'anisotropy'].includes(s.law)));
      line(`motor_v08_${name}`, 'columnas de v0.8 del CSV de dovelas solo con entradas nuevas', header.includes(',familia,fraccion_roca,') === hasNew, header, header);
      if (expect.loop && hasNew) line(`motor_v08_${name}`, 'el lazo se rotula «no lineal»', content.includes('Pasadas del lazo de resistencia no lineal'), name, name);
      // Huellas: la base de M1 para el informe, el CSV de resultados, el de dovelas y el PDF.
      console.log(`BASE-M1 ${name}: informe=${sha(content).slice(0, 16)} csv=${sha(c.csv).slice(0, 16)} dovelas=${sha(c.slicesCsv).slice(0, 16)} pdf=${sha(normalize(c.pdf)).slice(0, 16)} (${c.pdf.length} bytes)`);
    }
  }
} finally {
  await Promise.all(servers.map((s) => s.close()));
}
if (failures > 0) {
  console.log(`RESULTADO: ${failures} diferencias contra ${baseRef}`);
  process.exitCode = 1;
} else {
  console.log(`RESULTADO: todo IGUAL contra ${baseRef} (${baseSha.slice(0, 7)})${excepted > 0 ? `, salvo ${excepted} excepciones declaradas (${excepcionesResumen(excepted, exceptedE18n)})` : ''}`);
}
