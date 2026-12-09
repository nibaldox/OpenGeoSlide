// `validateLocal03` (MB3-E9 E-4): la validación local del documento 0.3, espejo de `crates/ogs-wall/src/model.rs` (`read`, `validate_a`, `validate_embedment`,
// `validate_basal_part`, `validate_strata`, `validate_rows`, `validate_tendon_and_bond`, `validate_structure` y `Basal::from_value`/`check`), con los mismos
// textos y las mismas rutas. Devuelve una LISTA de incidencias en el orden del motor: la primera es la que daría el motor (paridad en
// `validate03.engine.test.ts`); el motor sigue siendo la autoridad.
//
// Lo que NO da este módulo, a propósito (como `validateLocal02`): un dato que falta. Que falte un obligatorio (también los condicionales: `profile_spacing`
// con `secant_pile`, `unit_weight_sat` donde cruza la napa, `coefficient` con `pressure > 0`, `nc`, `c_u` de fondo…) lo cuentan `missingFields` y el estado
// del paso («Faltan N datos»), no un error; y un campo de otro tipo lo dice el esquema del motor. Una regla que se evalúa sobre varios campos solo se evalúa
// si todos están y son números.
//
// No importa nada del núcleo (cada nombre cuesta pegamento en la ruta de muros).

import type { Doc, Issue } from '../../form';
import { segments03 } from './steps03';

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const present = (x: unknown): boolean => x !== undefined && x !== null;
const shown = (x: unknown): string => (typeof x === 'string' ? x : JSON.stringify(x));

/** Valor de una ruta (`ground.strata[0].top_depth`) o `undefined`. */
export function valueAt03(doc: unknown, path: string): unknown {
  let node: unknown = doc;
  for (const seg of segments03(path)) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[seg];
  }
  return node;
}

/** El agua de la excavación, γ_w por omisión (kN/m³). */
export const WATER_UNIT_WEIGHT_03 = 9.81;
/** Nc máximo de los gráficos (BASAL_NC_MAX del motor). */
export const BASAL_NC_MAX_03 = 12;

/** Las combinaciones de la tabla 6 de FHWA-IF-99-015 (suelo → densidades), para la regla `combinación no válida`. */
const TABLE6_DENSITIES: Record<string, readonly string[]> = {
  sand_and_gravel: ['loose', 'medium_dense', 'dense'],
  sand: ['loose', 'medium_dense', 'dense'],
  sand_and_silt: ['loose', 'medium_dense', 'dense'],
  silt_clay_low_plasticity: ['stiff', 'hard'],
};

const BASAL_FIELDS = ['method', 'width', 'length', 'nc', 'firm_depth', 'condition'];

export function validateLocal03(doc: Doc): Issue[] {
  const out: Issue[] = [];
  const add = (path: string, message: string): void => void out.push({ path, message });
  const positive = (path: string, x: unknown): boolean => {
    if (isNum(x) && !(x > 0)) add(path, 'debe ser mayor que 0');
    return !isNum(x) || x > 0;
  };
  const nonNegative = (path: string, x: unknown): boolean => {
    if (isNum(x) && !(x >= 0)) add(path, 'debe ser mayor o igual que 0');
    return !isNum(x) || x >= 0;
  };
  const friction = (path: string, x: unknown): void => {
    if (isNum(x) && !(x > 0 && x < 50)) add(path, 'debe estar entre 0 y 50 grados, sin incluirlos');
  };
  const angle = (path: string, x: unknown): void => {
    if (isNum(x) && !(x >= 0 && x <= 45)) add(path, 'debe estar entre 0 y 45 grados');
  };
  const nonBlank = (path: string, x: unknown): void => {
    if (typeof x === 'string' && x.trim() === '') add(path, 'no puede estar vacío');
  };

  // ── La raíz (`read`) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  // Un `null` explícito NO es un valor ausente para el motor: `read` lo trata como cualquier otro valor equivocado (U-01), con los mismos mensajes. Solo `undefined` es «no está».
  // El orden es el del motor (U-02): formato → versión desconocida → unidades → (el tipo) → «anchored_wall pide la 0.3».
  const { format, version, units } = doc;
  if (format !== undefined && format !== 'opengeoslide-wall') add('format', 'se esperaba "opengeoslide-wall"');
  if (version !== undefined && version !== '0.1' && version !== '0.2' && version !== '0.3') add('version', `versión no admitida: "${shown(version)}"; este motor lee la 0.1, la 0.2 y la 0.3`);
  if (units !== undefined && units !== 'SI') add('units', 'solo se admite "SI"');
  if (version === '0.1' || version === '0.2') add('version', 'el tipo "anchored_wall" pide "version": "0.3"');

  const wall = isObj(doc.wall) ? doc.wall : {};
  const ground = isObj(doc.ground) ? doc.ground : {};
  const anchors = isObj(doc.anchors) ? doc.anchors : {};
  const meta = isObj(doc.meta) ? doc.meta : {};
  if (wall.embedment !== undefined && !isObj(wall.embedment)) add('wall.embedment', 'debe ser un objeto');

  // ── `validate_a` ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  nonBlank('meta.id', meta.id);
  nonBlank('meta.title', meta.title);
  const h = wall.height;
  positive('wall.height', h);

  const level = isObj(ground.water) ? ground.water : undefined;
  if (level) {
    nonNegative('ground.water.table_depth', level.table_depth);
    positive('ground.water.unit_weight', level.unit_weight);
    nonNegative('ground.water.excavation_depth', level.excavation_depth);
  }
  const gammaW = level && isNum(level.unit_weight) ? level.unit_weight : WATER_UNIT_WEIGHT_03;

  // Los estratos (`validate_strata`).
  const strata = Array.isArray(ground.strata) ? ground.strata : undefined;
  if (strata) {
    if (strata.length === 0) add('ground.strata', 'debe tener al menos un estrato');
    const tops = strata.map((s) => (isObj(s) ? s.top_depth : undefined));
    if (isNum(tops[0]) && tops[0] !== 0) add('ground.strata[0].top_depth', 'el primer estrato empieza en 0');
    for (let i = 1; i < strata.length; i += 1) {
      const [top, previous] = [tops[i], tops[i - 1]];
      if (isNum(top) && isNum(previous) && top <= previous) add(`ground.strata[${i}].top_depth`, 'deben ir en orden creciente');
    }
    strata.forEach((raw, i) => {
      if (!isObj(raw)) return;
      const path = `ground.strata[${i}]`;
      nonBlank(`${path}.name`, raw.name);
      positive(`${path}.unit_weight`, raw.unit_weight);
      friction(`${path}.friction_angle`, raw.friction_angle);
      if (isNum(raw.cohesion) && raw.cohesion !== 0) add(`${path}.cohesion`, 'la 0.3 solo admite cohesion = 0');
      nonNegative(`${path}.bond_ultimate_transfer`, raw.bond_ultimate_transfer);
      const sat = raw.unit_weight_sat;
      if (isNum(sat)) {
        if (level) {
          if (sat <= gammaW) add(`${path}.unit_weight_sat`, 'debe ser mayor que el peso unitario del agua');
        } else positive(`${path}.unit_weight_sat`, sat);
      }
    });
  }
  // La napa entre z_w y H (si z_w < H).
  if (level && isNum(level.table_depth) && isNum(h) && level.table_depth < h) {
    const ze = level.excavation_depth;
    if (isNum(ze) && !(ze >= level.table_depth && ze <= h)) add('ground.water.excavation_depth', 'debe estar entre table_depth y height');
  }

  // La sobrecarga.
  if (isObj(ground.surcharge)) {
    const { pressure, coefficient } = ground.surcharge;
    nonNegative('ground.surcharge.pressure', pressure);
    if (isNum(coefficient)) nonNegative('ground.surcharge.coefficient', coefficient);
  }

  // Las filas (`validate_rows`).
  const rows = Array.isArray(anchors.rows) ? anchors.rows.map((r) => (isObj(r) ? r : {})) : undefined;
  if (rows) {
    if (rows.length === 0) add('anchors.rows', 'debe tener al menos una fila');
    rows.forEach((row, i) => {
      const path = `anchors.rows[${i}].depth`;
      const z = row.depth;
      if (!positive(path, z)) return;
      const previous = i > 0 ? rows[i - 1]?.depth : undefined;
      if (isNum(z) && isNum(h) && z >= h) add(path, 'debe ser menor que wall.height');
      else if (isNum(z) && isNum(previous) && z <= previous) add(path, 'deben ir en orden creciente');
    });
  }
  angle('anchors.inclination', anchors.inclination);
  positive('anchors.spacing', anchors.spacing);
  rows?.forEach((row, i) => {
    angle(`anchors.rows[${i}].inclination`, row.inclination);
    positive(`anchors.rows[${i}].spacing`, row.spacing);
  });

  // El elemento de anclaje, el bulbo y el tramo libre (`validate_tendon_and_bond`).
  const tendon = isObj(anchors.tendon) ? anchors.tendon : {};
  if (tendon.type === 'strand') positive('anchors.tendon.strand_smts', tendon.strand_smts);
  else if (tendon.type === 'bar' && present(tendon.strand_smts)) add('anchors.tendon.strand_smts', 'no corresponde con type "bar"');

  const bond = isObj(anchors.bond) ? anchors.bond : {};
  const transferRules = (path: string, transfer: unknown): void => {
    if (isNum(transfer)) {
      positive(path, transfer);
    } else if (isObj(transfer) && transfer.table === 'fhwa_table_6') {
      const { soil, density, spt_n: sptN } = transfer;
      // Con el suelo o la densidad sin elegir (el formulario los pide), lo dice `missingFields`; una combinación elegida que no va, es la regla.
      if (typeof soil !== 'string' || typeof density !== 'string') return;
      if (!TABLE6_DENSITIES[soil]?.includes(density)) {
        add(path, `combinación no válida de la tabla 6 de FHWA: soil "${shown(soil)}" con density "${shown(density)}"`);
        return;
      }
      if (isNum(sptN)) {
        if (!Number.isInteger(sptN) || Math.abs(sptN) >= 9.2e18) add(`${path}.spt_n`, 'debe ser un número entero, con parte decimal nula y dentro del rango de 64 bits');
        else nonNegative(`${path}.spt_n`, sptN);
      }
    }
  };
  const unbondedRules = (path: string, unbonded: unknown): void => {
    if (!isObj(unbonded)) return;
    positive(`${path}.min_length`, unbonded.min_length);
    if (isNum(unbonded.margin)) positive(`${path}.margin`, unbonded.margin);
  };
  transferRules('anchors.bond.ultimate_transfer', bond.ultimate_transfer);
  positive('anchors.bond.factor_of_safety', bond.factor_of_safety);
  positive('anchors.bond.min_length', bond.min_length);
  positive('anchors.bond.length_step', bond.length_step);
  if (isNum(bond.max_length) && isNum(bond.min_length) && bond.max_length < bond.min_length) add('anchors.bond.max_length', 'debe ser mayor o igual que min_length');
  if (bond.by_stratum === true && present(bond.ultimate_transfer)) add('anchors.bond.ultimate_transfer', 'no corresponde con by_stratum: true');
  unbondedRules('anchors.unbonded', anchors.unbonded);

  rows?.forEach((row, i) => {
    if (isObj(row.bond)) {
      const own = row.bond;
      const path = `anchors.rows[${i}].bond`;
      transferRules(`${path}.ultimate_transfer`, own.ultimate_transfer);
      positive(`${path}.factor_of_safety`, own.factor_of_safety);
      positive(`${path}.min_length`, own.min_length);
      positive(`${path}.length_step`, own.length_step);
      const max = own.max_length ?? bond.max_length;
      const min = own.min_length ?? bond.min_length;
      if (isNum(max) && isNum(min) && max < min) add(`${path}.max_length`, 'debe ser mayor o igual que min_length');
      const byStratum = (own.by_stratum ?? bond.by_stratum) === true;
      if (byStratum && (present(own.ultimate_transfer) || present(bond.ultimate_transfer))) {
        add(present(own.ultimate_transfer) ? `${path}.ultimate_transfer` : `${path}.by_stratum`, 'no corresponde con by_stratum: true');
      }
    }
    unbondedRules(`anchors.rows[${i}].unbonded`, row.unbonded);
  });

  nonNegative('anchors.min_cover', anchors.min_cover);
  friction('anchors.plane_phi', anchors.plane_phi);

  // El muro: la separación de perfiles, el empotramiento y la capacidad de corte.
  const construction = wall.construction;
  if (construction === 'secant_pile') positive('wall.profile_spacing', wall.profile_spacing);
  else if ((construction === 'diaphragm' || construction === 'sheet_pile') && present(wall.profile_spacing)) add('wall.profile_spacing', 'solo se usa con secant_pile');
  if (isObj(wall.embedment)) {
    const { method, depth } = wall.embedment;
    if (method === 'none') {
      if (present(depth)) add('wall.embedment.depth', 'solo se usa con method "given"');
    } else if (method === 'given') nonNegative('wall.embedment.depth', depth);
    else if (typeof method === 'string') add('wall.embedment.method', 'la 0.3 admite "none" y "given" (el empotramiento no se verifica)');
  }
  positive('wall.shear_capacity', wall.shear_capacity);

  // La sección (`validate_structure`).
  if (isObj(doc.structure)) {
    const { steel_yield: fy, allowable_ratio: ratio, catalog } = doc.structure;
    positive('structure.steel_yield', fy);
    if (isNum(ratio) && !(ratio > 0 && ratio <= 1)) add('structure.allowable_ratio', 'debe ser mayor que 0 y como máximo 1');
    if (present(catalog)) {
      if (typeof construction === 'string' && construction !== 'secant_pile') add('structure.catalog', 'solo se usa con secant_pile');
      else if (Array.isArray(catalog)) {
        if (catalog.length === 0) add('structure.catalog', 'el catálogo debe tener al menos un perfil');
        catalog.forEach((profile, i) => {
          if (!isObj(profile)) return;
          positive(`structure.catalog[${i}].section_modulus`, profile.section_modulus);
          positive(`structure.catalog[${i}].depth`, profile.depth);
          positive(`structure.catalog[${i}].flange_width`, profile.flange_width);
          if (typeof profile.id === 'string' && catalog.slice(0, i).some((earlier) => isObj(earlier) && earlier.id === profile.id)) add('structure.catalog', `id repetido: "${profile.id}"`);
        });
      }
    }
  }

  // ── `basal` (`Basal::from_value` y `check`) y la resistencia no drenada de los estratos (`validate_basal_part`) ─────────────────────────
  const raw = doc.basal;
  if (raw !== undefined) {
    if (!isObj(raw)) add('basal', 'debe ser un objeto');
    else {
      const unknown = Object.keys(raw).find((key) => !BASAL_FIELDS.includes(key));
      if (unknown !== undefined) add(`basal.${unknown}`, 'campo desconocido');
      for (const key of ['width', 'length', 'nc', 'firm_depth']) {
        const x = raw[key];
        if (present(x) && !isNum(x)) add(`basal.${key}`, 'debe ser un número finito');
      }
      const { method, width, length, nc, firm_depth: firm, condition } = raw;
      const known = method === 'das_chang' || method === 'terzaghi' || method === 'bjerrum_eide';
      if (present(method) && !known) add('basal.method', 'debe ser "das_chang" o "terzaghi" o "bjerrum_eide"');
      positive('basal.width', width);
      if (present(length) && isNum(length)) {
        if (known && method !== 'das_chang') add('basal.length', 'solo se usa con "das_chang"');
        else if (length <= 0) add('basal.length', 'debe ser mayor que 0');
        else if (isNum(width) && length < width) add('basal.length', 'debe ser ≥ basal.width');
      }
      if (known && isNum(nc)) {
        if (method === 'das_chang') add('basal.nc', 'solo se usa con "terzaghi" y "bjerrum_eide"');
        else if (!(nc > 0 && nc <= BASAL_NC_MAX_03)) add('basal.nc', 'debe ser mayor que 0 y como máximo 12');
      }
      if (isNum(firm)) {
        if (firm < 0) add('basal.firm_depth', 'debe ser mayor o igual que 0');
        else if (isNum(h) && firm <= h) add('basal.firm_depth', 'debe ser mayor que wall.height');
      }
      if (present(condition) && condition !== 'permanent' && condition !== 'temporary') add('basal.condition', 'debe ser "permanent" o "temporary"');
    }
  }
  strata?.forEach((s, i) => {
    if (isObj(s)) positive(`ground.strata[${i}].undrained_strength`, s.undrained_strength);
  });

  // El barrido de la 0.1 no existe en la 0.3 (la última regla de §4).
  if (present(doc.optimization)) add('optimization', 'la 0.3 no tiene barrido');
  return out;
}
