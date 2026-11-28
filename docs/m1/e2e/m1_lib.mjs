// M1-1 W-B · utilidades de los recorridos del lienzo con juntas (puerto 5192 por defecto; 5193 para el segundo servidor, si hace falta).
// Reutiliza `lib.mjs` de I-W (docs/fase3/iw/e2e). No es un recorrido: el nombre no empieza por `m1_lienzo_`, así que la regresión no lo ejecuta.
//
// Uso de cada recorrido (desde la raíz del repo, con `vite preview` de apps/web/dist en 5192):
//   TMPDIR=<scratch> OGS_REPO=$PWD OGS_URL=http://127.0.0.1:5192/ OGS_BIN=<ogs con la 0.8> node docs/m1/e2e/m1_lienzo_<nombre>.mjs
// Necesitan Chrome (/usr/bin/google-chrome-stable), playwright-core y axe-core (en $TMPDIR/x8-ux/node_modules, como iw_h_axe.mjs).
// Los recorridos de bases gobernadas y de descargas necesitan el motor con la 0.8 (fase B de M1-1); el del achurado y el de axe sin resultado, no.
process.env.OGS_URL ??= 'http://127.0.0.1:5192/';
process.env.TMPDIR ??= process.env.TEMP ?? '/tmp';

export const lib = await import('../../fase3/iw/e2e/lib.mjs');
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const REPO = process.env.OGS_REPO ?? process.cwd();

/** V047a (talud homogéneo 2:1, desliza hacia −x) con dos familias de juntas en `soil`: la 1 baja a la izquierda con ventana ancha (gobierna casi toda la base) y la 2 a la derecha con escalón. */
export function jointModel({ withJoints = true, version = '0.8', residual = false, soft = false } = {}) {
  const raw = JSON.parse(readFileSync(path.join(REPO, 'verification/cases/V047a.json'), 'utf8'));
  const model = raw.model ?? raw;
  const soil = { ...model.materials[0], name: 'Roca con juntas' };
  if (withJoints) {
    soil.joints = [
      { dip: 30, dip_direction: 'left', a: 10, b: 60, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 15 } },
      { dip: 60, dip_direction: 'right', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 0, friction_angle: 25 } },
    ];
    // `soft`: juntas de resistencia parecida a la de la matriz (c 3 kPa, φ 22°) y ventana estrecha (el modelo de `m1_lienzo_bases`). Con el motor de 894d022 la crítica es un
    // círculo de r ≈ 26 m que atraviesa la región (FS ≈ 1,06) y la junta gobierna 44 o 45 de las 51 bases: se ven las bases gobernadas y las que no.
    if (soft) {
      soil.joints = [
        { dip: 30, dip_direction: 'left', a: 5, b: 25, strength: { model: 'mohr_coulomb', cohesion: 3, friction_angle: 22 } },
        { dip: 60, dip_direction: 'right', a: 5, b: 5, strength: { model: 'mohr_coulomb', cohesion: 3, friction_angle: 22 } },
      ];
    }
  }
  // Con `residual`: el estado de resistencia «residual» (F8.6), con la residual del material y la de cada junta Mohr-Coulomb.
  if (residual) {
    soil.residual = { cohesion: 1, friction_angle: 15 };
    soil.joints = soil.joints.map((j, k) => ({ ...j, strength: { ...j.strength, residual: { cohesion: 0, friction_angle: k === 0 ? 12 : 20 } } }));
  }
  return { ...model, version: withJoints ? version : model.version, materials: [soil], analysis: { ...model.analysis, methods: ['bishop', 'spencer'], ...(residual ? { strength_state: 'residual' } : {}) } };
}

export function writeModel(name, model) {
  const file = path.join(process.env.TMPDIR, `${name}.ogs.json`);
  writeFileSync(file, JSON.stringify(model, null, 2));
  return file;
}

/**
 * Abre la aplicación. Con `engine: true` espera el banner del motor real (WASM con la 0.8: fase B); sin él solo espera el lienzo, porque el recorrido
 * no calcula (la fase A corre sin el motor nuevo, con la web de `apps/web/dist`).
 */
export async function startM1(page, { engine = false } = {}) {
  if (engine) return lib.start(page);
  await page.goto(lib.URL_);
  await page.waitForSelector('[data-layer="regions"]', { timeout: 30000 });
  await page.waitForTimeout(400);
}

/** Selectores del lienzo del editor. */
export const CANVAS = '[data-testid="editor-canvas"] svg';

/** Lo que el lienzo dice de las juntas, leído del DOM. */
export function readJoints(page) {
  return page.evaluate(() => {
    const svg = document.querySelector('[data-testid="editor-canvas"] svg');
    const layer = svg?.querySelector('[data-layer="joints"]');
    const patterns = [...(svg?.querySelectorAll('defs pattern') ?? [])].map((p) => ({ id: p.id, transform: p.getAttribute('patternTransform'), dash: p.querySelector('line')?.getAttribute('stroke-dasharray') ?? null, stroke: p.querySelector('line')?.getAttribute('stroke') }));
    const hatches = [...(layer?.querySelectorAll('polygon[data-joint-hatch]') ?? [])].map((p) => ({ family: Number(p.getAttribute('data-joint-hatch')), fill: p.getAttribute('fill'), points: p.getAttribute('points') }));
    const region = svg?.querySelector('[data-layer="regions"] polygon[data-region]');
    return {
      hasLayer: Boolean(layer),
      ariaHidden: layer?.getAttribute('aria-hidden') ?? null,
      pointerEvents: layer?.getAttribute('pointer-events') ?? null,
      focusables: layer ? layer.querySelectorAll('[tabindex], a, button, [role]').length : 0,
      patterns,
      hatches,
      arrows: layer ? layer.querySelectorAll('[data-joint-arrow]').length : 0,
      regionPoints: region?.getAttribute('points') ?? null,
      description: document.querySelector('[data-testid="joints-description"]')?.textContent ?? null,
      legend: [...document.querySelectorAll('ul.legend[aria-label="Leyenda de la sección"] li')].map((li) => ({ text: li.textContent.trim(), hasSvg: Boolean(li.querySelector('svg.hatch-joint')) })),
    };
  });
}

/** Las dovelas cuya base gobierna una junta (t < 1) de un método del informe, como índices ordenados. */
export const governedOf = (result) => (result?.strength?.slices ?? []).filter((e) => e.law === 'joint' && e.rock_fraction < 1).map((e) => e.index).sort((a, b) => a - b);

/** Hay motor con la 0.8 (fase B): `OGS_V08_ENGINE` definido y `OGS_BIN` y el WASM que lo conocen. */
export const HAS_ENGINE = process.env.OGS_V08_ENGINE !== undefined;
