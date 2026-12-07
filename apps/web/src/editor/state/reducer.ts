// Reductor puro del editor (X3 §2.1, brief F1-W/W1). Ninguna función de este módulo muta sus argumentos.
//
// Reglas:
//  - un cambio de `doc` empuja el documento anterior a `history.past` (máximo 200), vacía `future` y sube `revision`;
//  - las `UiAction` nunca entran en el historial;
//  - dentro de un gesto (`beginGesture`) las acciones modifican `doc` pero no apilan; `endGesture` apila una sola
//    entrada (`gesture.before`) y `cancelGesture` restaura `before`;
//  - un comando inválido o que no cambia nada devuelve **el mismo objeto de estado** (sin historial ni revisión);
//  - el último elemento de `past` es el documento inmediatamente anterior; el de `future`, el siguiente al rehacer.

import type { Material, Point, Region, Reinforcement } from '../../engine/types';
import type {
  EditorCommand,
  EditorState,
  EditorUi,
  ModelDoc,
  Selection,
  UiAction,
} from '../types';
import { isRigidMaterial, lastRoleText, RIGID_PROTECTED_TEXT, RIGID_RESERVED_TEXT, RIGID_ROLE_PROTECTED_TEXT, RIGID_ROLE_REFUSAL_TEXT } from '../../bridge/rigidMaterial';
import { hasRoleMode } from '../../engine/rigidWall';
import { VERSION_FIELD_TABLE } from '../../io/ogsJson';
import { isJointModel, versionAtLeast } from '../../engine/materialModels';
import { allFinite, copyPoints, deepEqual, isFiniteNumber, isPoint, isPointList } from './docUtils';
import { checkPoreGridPoints, isValidLine, piezometricIdError, piezometricRemoveBlock, poreGridIdError, poreGridRemoveBlock, renameMaterialRefs, renameVariableTargets } from './waterNamed';
import { lastRoleCause, protectionBreach, unitsLabelRefusal } from './protection';
import { convertDocUnits, isUnitSystem } from './units';

export const HISTORY_LIMIT = 200;

export const DEFAULT_SNAP: EditorUi['snap'] = { vertex: true, axis: true, gridStep: null, radiusPx: 10 };

export function createInitialState(doc: ModelDoc, fileName: string | null = null): EditorState {
  return {
    doc,
    revision: 0,
    docEpoch: 0,
    ui: { tool: 'select', selection: { kind: 'none' }, viewport: null, snap: { ...DEFAULT_SNAP }, tracePoints: 0 },
    history: { past: [], future: [] },
    file: { name: fileName, savedRevision: 0 },
    diagnostics: { status: 'idle', issues: [], revision: 0 },
    gesture: null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Comandos sobre el documento
// ---------------------------------------------------------------------------------------------------------------

type Mutable = Record<string, unknown>;

/** Copia superficial de `base` aplicando `patch`; un valor `undefined` elimina la clave. */
function mergePatch<T extends object>(base: T, patch: object): T {
  const out: Mutable = { ...(base as Mutable) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete out[key];
    else out[key] = value;
  }
  return out as T;
}

function omitKey<T extends object>(base: T, key: string): T {
  const out: Mutable = { ...(base as Mutable) };
  delete out[key];
  return out as T;
}

function inRange(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < length;
}

/** Sube de 0.1 a 0.2 (sismo o cargas); nunca baja una versión mayor (R10B-08: un documento 0.3 no pasa a 0.2). */
function ensureV02(doc: ModelDoc): ModelDoc {
  return doc.version === '0.1' ? { ...doc, version: '0.2' } : doc;
}

/**
 * Mantiene la invariante «la versión del documento alcanza para sus campos» (R10B-08, F3.9, F4.1, F5.1, F6.1) usando la tabla única
 * `VERSION_FIELD_TABLE` de `ogsJson.ts`. Nunca baja la versión en memoria: el motor acepta versiones superiores y al guardar se
 * recalcula la versión mínima con `minimalVersion`.
 */
function syncVersion(doc: ModelDoc): ModelDoc {
  for (let i = VERSION_FIELD_TABLE.length - 1; i >= 0; i -= 1) {
    const gate = VERSION_FIELD_TABLE[i]!;
    if (gate.fields(doc).length > 0) {
      return versionAtLeast(doc.version, gate.version) ? doc : { ...doc, version: gate.version };
    }
  }
  return doc;
}

/**
 * MB-E33.9 (R-E-01): `material` cambiaría un material del documento que es el muro rígido (criterio de `bridge/rigidMaterial.ts`, que no carga el
 * mapeo de ningún puente). Un upsert idéntico no cambia nada y no cuenta; un material nuevo (id que no está en el documento) tampoco.
 */
export function isProtectedMaterialChange(doc: ModelDoc, material: Material): boolean {
  const current = doc.materials.find((m) => m.id === material.id);
  return current !== undefined && isRigidMaterial(current, doc.units, doc.materials) && !deepEqual(current, material);
}

export function materialInUse(doc: ModelDoc, materialId: string): boolean {
  return doc.regions.some((r) => r.material === materialId);
}

function hasMaterial(doc: ModelDoc, materialId: string): boolean {
  return doc.materials.some((m) => m.id === materialId);
}

function isLoad(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v.id !== undefined && v.id !== null && typeof v.id !== 'string') return false;
  // v0.10 (F10.5): `excess_pore_pressure` es un booleano (solo la forma; en una carga lineal lo señala `validateLocal`).
  if (v.type === 'udl') return isFiniteNumber(v.x1) && isFiniteNumber(v.x2) && isFiniteNumber(v.q) && isOptionalBoolean(v.excess_pore_pressure);
  if (v.type === 'line') return isFiniteNumber(v.x) && isFiniteNumber(v.p) && isFiniteNumber(v.angle);
  return false;
}

const optionalFinite = (v: unknown): boolean => v === undefined || v === null || isFiniteNumber(v);
const isOptionalString = (v: unknown): boolean => v === undefined || v === null || typeof v === 'string';
const isOptionalBoolean = (v: unknown): boolean => v === undefined || v === null || typeof v === 'boolean';
/** `materials[i].drawdown` (v0.10, E20b §1): ausente, `null` o `{ c_r, phi_r }` con los dos números finitos. */
function isOptionalDrawdown(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v !== 'object' || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return isFiniteNumber(d.c_r) && isFiniteNumber(d.phi_r);
}

const TENSION_FIELDS = ['type', 'id', 'x1', 'y1', 'x2', 'y2', 'application', 'tensile_capacity', 'end1_capacity', 'end2_capacity', 'spacing', 'direction', 'pullout'];
const PILE_FIELDS = ['type', 'id', 'x1', 'y1', 'x2', 'y2', 'application', 'force', 'spacing', 'direction', 'angle', 'lateral_pressure', 'capacity'];
const SHEET_PILE_FIELDS = ['type', 'id', 'x1', 'y1', 'x2', 'y2', 'application', 'force', 'direction', 'angle'];

/** `lateral_pressure` de un pilote (v0.5, E15i-1): `model` y `location` de la lista, `diameter` finito, sin otras claves. Ausente o `null` vale. */
function isLateralPressure(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  return (
    Object.keys(p).every((k) => k === 'model' || k === 'diameter' || k === 'location') &&
    p.model === 'ito_matsui' &&
    isFiniteNumber(p.diameter) &&
    (p.location === 'centroid' || p.location === 'slip_surface')
  );
}

/** `capacity` de un pilote (v0.5, E15i-1): `shear` y `moment` finitos opcionales, sin otras claves. El rango y que no esté vacía los señala `validateLocal`. */
function isPileCapacity(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  return Object.keys(p).every((k) => k === 'shear' || k === 'moment') && optionalFinite(p.shear) && optionalFinite(p.moment);
}

function isPullout(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  const only = (keys: string[]): boolean => Object.keys(p).every((k) => keys.includes(k));
  if (p.model === 'bond') return only(['model', 'strength', 'bonded_length']) && isFiniteNumber(p.strength) && optionalFinite(p.bonded_length);
  if (p.model === 'interface') {
    return only(['model', 'adhesion', 'friction_angle', 'coverage']) && isFiniteNumber(p.adhesion) && isFiniteNumber(p.friction_angle) && isFiniteNumber(p.coverage);
  }
  if (p.model === 'development') return only(['model', 'length1', 'length2']) && isFiniteNumber(p.length1) && isFiniteNumber(p.length2);
  return false;
}

/**
 * Forma de un refuerzo (v0.4): tipo conocido, solo las claves de ese tipo (sin `location`, E14m-3), `id` de texto, coordenadas y números
 * finitos, enumeraciones del contrato. Los rangos, el id vacío o repetido y la tablestaca inclinada los señala `validateLocal` (F4.2).
 */
function isReinforcement(value: unknown): value is Reinforcement {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const tension = v.type === 'anchor' || v.type === 'nail' || v.type === 'geosynthetic';
  if (!tension && v.type !== 'pile' && v.type !== 'sheet_pile') return false;
  const allowed = tension ? TENSION_FIELDS : v.type === 'pile' ? PILE_FIELDS : SHEET_PILE_FIELDS;
  if (!Object.keys(v).every((k) => allowed.includes(k) || v[k] === undefined)) return false;
  if (typeof v.id !== 'string') return false;
  if (!(isFiniteNumber(v.x1) && isFiniteNumber(v.y1) && isFiniteNumber(v.x2) && isFiniteNumber(v.y2))) return false;
  if (v.application !== 'active' && v.application !== 'passive') return false;
  if (tension) {
    return (
      (v.direction === 'axial' || v.direction === 'tangent' || v.direction === 'bisector') &&
      isFiniteNumber(v.tensile_capacity) &&
      optionalFinite(v.end1_capacity) &&
      optionalFinite(v.end2_capacity) &&
      optionalFinite(v.spacing) &&
      isPullout(v.pullout)
    );
  }
  // Pilote (E15i-1): `force` o `lateral_pressure` (la exclusión de los dos la señala `validateLocal`); la tablestaca siempre lleva `force`.
  const forceOk = v.type === 'pile' ? isFiniteNumber(v.force) || (v.force == null && v.lateral_pressure != null) : isFiniteNumber(v.force);
  return (
    (v.direction === 'angle' || v.direction === 'tangent' || v.direction === 'perpendicular') &&
    forceOk &&
    optionalFinite(v.angle) &&
    (v.type === 'sheet_pile' || optionalFinite(v.spacing)) &&
    isLateralPressure(v.lateral_pressure) &&
    isPileCapacity(v.capacity)
  );
}

/** Copia del refuerzo sin los opcionales `undefined` o `null` (un `null` es ausente, como en el motor) y sin compartir el `pullout`. */
function copyReinforcement(r: Reinforcement): Reinforcement {
  const out: Mutable = {};
  for (const [key, value] of Object.entries(r)) {
    if (value === undefined || value === null) continue;
    out[key] = key === 'pullout' || key === 'capacity' || key === 'lateral_pressure' ? Object.fromEntries(Object.entries(value as object).filter(([, x]) => x !== undefined && x !== null)) : value;
  }
  return out as unknown as Reinforcement;
}

const SHANSEP_FIELDS = ['ratio', 'exponent', 'ocr', 'pop', 'ocr_by_elevation'];

function isOptionalShansep(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as Record<string, unknown>;
  return (
    Object.keys(s).every((k) => SHANSEP_FIELDS.includes(k) || s[k] === undefined) &&
    isFiniteNumber(s.ratio) &&
    optionalFinite(s.exponent) &&
    optionalFinite(s.ocr) &&
    optionalFinite(s.pop) &&
    (s.ocr_by_elevation === undefined || s.ocr_by_elevation === null || isPointList(s.ocr_by_elevation))
  );
}

const optionalPointList = (v: unknown): boolean => v === undefined || v === null || isPointList(v);

/** Solo la forma de una `residual` (v0.8, F8.6): `cohesion` y `friction_angle` finitos; los rangos los señala `validateLocal`. */
function isOptionalResidual(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return Object.keys(r).every((k) => k === 'cohesion' || k === 'friction_angle' || r[k] === undefined) && isFiniteNumber(r.cohesion) && isFiniteNumber(r.friction_angle);
}

/** Solo la forma de la resistencia de una junta (v0.8, F8.5): `model` conocido y los campos de cada ley con su tipo; los rangos son de `validateLocal`. */
function isJointStrength(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const s = value as Record<string, unknown>;
  return (
    isJointModel(s.model) &&
    optionalFinite(s.cohesion) &&
    optionalFinite(s.friction_angle) &&
    optionalFinite(s.phi_r) &&
    optionalFinite(s.jrc) &&
    optionalFinite(s.jcs) &&
    optionalPointList(s.strength_curve) &&
    isOptionalResidual(s.residual)
  );
}

/** Solo la forma de `joints` (v0.8, F8.5): una lista de familias con `dip`, `dip_direction`, `a`, `b` y `strength`. */
function isOptionalJoints(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (!Array.isArray(value)) return false;
  return value.every((j) => {
    if (typeof j !== 'object' || j === null || Array.isArray(j)) return false;
    const r = j as Record<string, unknown>;
    return isFiniteNumber(r.dip) && (r.dip_direction === 'right' || r.dip_direction === 'left') && isFiniteNumber(r.a) && isFiniteNumber(r.b) && isJointStrength(r.strength);
  });
}

function isOptionalNonCircular(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const nc = value as Record<string, unknown>;
  return (
    Object.keys(nc).every((k) => k === 'seeds' || k === 'max_vertices' || k === 'global' || nc[k] === undefined) &&
    optionalFinite(nc.seeds) &&
    optionalFinite(nc.max_vertices) &&
    isOptionalGlobal(nc.global)
  );
}

/** Solo la forma de `non_circular.global` (F7.1); los rangos los señala `validateLocal`. */
function isOptionalGlobal(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const g = value as Record<string, unknown>;
  return (
    Object.keys(g).every((k) => ['algorithm', 'generated', 'seed', 'polish'].includes(k) || g[k] === undefined) &&
    (g.algorithm === undefined || g.algorithm === null || typeof g.algorithm === 'string') &&
    optionalFinite(g.generated) &&
    optionalFinite(g.seed) &&
    (g.polish === undefined || g.polish === null || typeof g.polish === 'boolean')
  );
}

function isMaterial(value: unknown): value is Material {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  // Solo la forma (números finitos): los rangos y los campos prohibidos por modelo los señala `validateLocal` (F3.2, F6.2, F6.3).
  const common =
    typeof m.id === 'string' &&
    m.id !== '' &&
    typeof m.name === 'string' &&
    isFiniteNumber(m.unit_weight) &&
    optionalFinite(m.unit_weight_sat) &&
    optionalFinite(m.ru) &&
    optionalFinite(m.ucs) &&
    optionalFinite(m.gsi) &&
    optionalFinite(m.mi) &&
    optionalFinite(m.disturbance) &&
    isOptionalShansep(m.shansep) &&
    // v0.8 (F8.2 a F8.6): solo la forma de los campos nuevos.
    optionalFinite(m.phi_r) &&
    optionalFinite(m.jrc) &&
    optionalFinite(m.jcs) &&
    optionalPointList(m.strength_curve) &&
    optionalPointList(m.anisotropy) &&
    isOptionalJoints(m.joints) &&
    isOptionalResidual(m.residual) &&
    // v0.10 (F10.2 a F10.5, E20b §1): solo la forma de los campos nuevos; sus rangos y exclusiones los dice `validateLocal`.
    isOptionalString(m.piezometric) &&
    isOptionalString(m.pore_grid) &&
    (m.hu === undefined || m.hu === null || m.hu === 'auto' || isFiniteNumber(m.hu)) &&
    optionalFinite(m.bbar) &&
    isOptionalBoolean(m.bbar_fill) &&
    isOptionalDrawdown(m.drawdown);
  if (!common) return false;
  if (m.model === 'mohr_coulomb') return isFiniteNumber(m.cohesion) && isFiniteNumber(m.friction_angle);
  if (m.model === 'undrained') {
    return isFiniteNumber(m.undrained_strength) && optionalFinite(m.strength_datum) && optionalFinite(m.strength_gradient) && optionalFinite(m.strength_limit);
  }
  if (m.model === 'hoek_brown') {
    return isFiniteNumber(m.ucs) && isFiniteNumber(m.gsi) && isFiniteNumber(m.mi) && isFiniteNumber(m.disturbance);
  }
  if (m.model === 'shansep') {
    return m.shansep !== undefined && m.shansep !== null;
  }
  // v0.8 (F8.2, F8.3): los campos obligatorios de cada ley; su rango, `validateLocal`.
  if (m.model === 'barton_bandis') return isFiniteNumber(m.phi_r) && isFiniteNumber(m.jrc) && isFiniteNumber(m.jcs);
  if (m.model === 'shear_normal') return m.strength_curve !== undefined && m.strength_curve !== null;
  return false;
}

function withRegionPolygon(doc: ModelDoc, regionIndex: number, polygon: Point[]): ModelDoc {
  const regions = doc.regions.map((r, i): Region => (i === regionIndex ? { ...r, polygon } : r));
  return { ...doc, regions };
}

function withAnalysis(doc: ModelDoc, patch: object): ModelDoc {
  return { ...doc, analysis: mergePatch(doc.analysis, patch) };
}

/**
 * Aplica un comando al documento. Devuelve `null` si el comando es inválido (índice fuera de rango, valor no
 * finito, `material/remove` de un material en uso, `vertex/remove` que dejaría menos de 3 vértices, ...).
 * Puede devolver el mismo documento (misma referencia) o uno igual si el comando no cambia nada.
 */
export function applyCommand(doc: ModelDoc, cmd: EditorCommand): ModelDoc | null {
  return evaluateCommand(doc, cmd).next;
}

/**
 * Aplica el comando y, si el resultado rompería la protección del material del muro, lo rechaza con el aviso que el usuario debe conocer
 * (MB-E33.9 y MB-E33.10). `doc/load` es otro documento y no se compara con el anterior.
 */
function evaluateCommand(doc: ModelDoc, cmd: EditorCommand): { next: ModelDoc | null; refusal?: string } {
  const raw = applyCommandRaw(doc, cmd);
  if (raw === null || raw === doc) return { next: raw };
  const refusal = protectionRefusal(doc, cmd, raw);
  return refusal === null ? { next: syncVersion(raw) } : { next: null, refusal };
}

/** El texto del rechazo si `next` rompería la protección del muro, o `null`. */
function protectionRefusal(doc: ModelDoc, cmd: EditorCommand, next: ModelDoc): string | null {
  if (cmd.type === 'doc/load') return null;
  // MB-E33.11.b (precisa 10.e, R-P-07): «Solo cambiar la etiqueta» la decide el invariante, y el texto dice qué hacer (el mismo del diálogo de unidades).
  if (cmd.type === 'units/set' && next.units !== doc.units) {
    const text = unitsLabelRefusal(doc, next.units ?? 'SI');
    if (text !== null) return text;
  }
  const breach = protectionBreach(doc, next);
  if (breach === 'created') {
    // MB-E37.2: quitar el último material con rol deja a un suelo de 5000/45 (o con el id reservado) leyéndose como el muro: el texto nombra esa causa, no el genérico.
    const cause = lastRoleCause(doc, next);
    return cause === null ? RIGID_RESERVED_TEXT : lastRoleText(cause.walls, cause.soils);
  }
  return breach === null ? null : breach === 'role' ? RIGID_ROLE_REFUSAL_TEXT : RIGID_PROTECTED_TEXT;
}

/**
 * El texto de rechazar un `material/upsert` sobre el material protegido (MB-E33.9): si el cambio le quita, le cambia o le agrega el rol, el rechazo es el del rol, que solo crea el diseño de
 * muros (MB-E35.3); si no, con rol el material es el muro rígido y no se edita aquí, y sin rol es el texto de MB-E33.9.
 */
function protectedChangeText(doc: ModelDoc, material: Material): string {
  const current = doc.materials.find((m) => m.id === material.id);
  if ((current?.role ?? null) !== (material.role ?? null)) return RIGID_ROLE_REFUSAL_TEXT; // quita, cambia o agrega el rol (también al material de 5000/45 de un archivo sin rol)
  return hasRoleMode(doc.materials) ? RIGID_ROLE_PROTECTED_TEXT : RIGID_PROTECTED_TEXT;
}

function applyCommandRaw(doc: ModelDoc, cmd: EditorCommand): ModelDoc | null {
  switch (cmd.type) {
    case 'vertex/move': {
      const region = doc.regions[cmd.regionIndex];
      if (!region || !inRange(cmd.vertexIndex, region.polygon.length) || !isPoint(cmd.to)) return null;
      const polygon = region.polygon.map((p, i): Point => (i === cmd.vertexIndex ? [cmd.to[0], cmd.to[1]] : p));
      return withRegionPolygon(doc, cmd.regionIndex, polygon);
    }
    case 'vertex/insert': {
      const region = doc.regions[cmd.regionIndex];
      if (!region || !inRange(cmd.afterIndex, region.polygon.length) || !isPoint(cmd.at)) return null;
      const polygon = [...region.polygon];
      polygon.splice(cmd.afterIndex + 1, 0, [cmd.at[0], cmd.at[1]]);
      return withRegionPolygon(doc, cmd.regionIndex, polygon);
    }
    case 'vertex/remove': {
      const region = doc.regions[cmd.regionIndex];
      if (!region || !inRange(cmd.vertexIndex, region.polygon.length) || region.polygon.length <= 3) return null;
      return withRegionPolygon(
        doc,
        cmd.regionIndex,
        region.polygon.filter((_, i) => i !== cmd.vertexIndex),
      );
    }
    case 'region/add': {
      const r = cmd.region as unknown;
      if (typeof r !== 'object' || r === null) return null;
      const { material, polygon } = cmd.region;
      if (typeof material !== 'string' || !hasMaterial(doc, material)) return null;
      if (!isPointList(polygon) || polygon.length < 3) return null;
      return { ...doc, regions: [...doc.regions, { material, polygon: copyPoints(polygon) }] };
    }
    case 'region/setPolygon': {
      if (!inRange(cmd.regionIndex, doc.regions.length) || !isPointList(cmd.polygon) || cmd.polygon.length < 3) return null;
      return withRegionPolygon(doc, cmd.regionIndex, copyPoints(cmd.polygon));
    }
    case 'region/remove': {
      if (!inRange(cmd.regionIndex, doc.regions.length)) return null;
      return { ...doc, regions: doc.regions.filter((_, i) => i !== cmd.regionIndex) };
    }
    case 'region/setMaterial': {
      if (!inRange(cmd.regionIndex, doc.regions.length) || !hasMaterial(doc, cmd.materialId)) return null;
      return {
        ...doc,
        regions: doc.regions.map((r, i): Region => (i === cmd.regionIndex ? { ...r, material: cmd.materialId } : r)),
      };
    }
    case 'material/upsert': {
      if (!isMaterial(cmd.material)) return null;
      if (isProtectedMaterialChange(doc, cmd.material)) return null;
      const material: Material = { ...cmd.material };
      const index = doc.materials.findIndex((m) => m.id === material.id);
      const materials =
        index < 0 ? [...doc.materials, material] : doc.materials.map((m, i) => (i === index ? material : m));
      return { ...doc, materials };
    }
    case 'material/remove': {
      if (!hasMaterial(doc, cmd.materialId) || materialInUse(doc, cmd.materialId)) return null;
      return { ...doc, materials: doc.materials.filter((m) => m.id !== cmd.materialId) };
    }
    case 'water/setUnitWeight': {
      if (cmd.value === undefined) {
        if (!doc.water || doc.water.unit_weight === undefined) return doc;
        return { ...doc, water: omitKey(doc.water, 'unit_weight') };
      }
      if (!isFiniteNumber(cmd.value)) return null;
      return { ...doc, water: { ...(doc.water ?? {}), unit_weight: cmd.value } };
    }
    case 'piezo/set': {
      if (cmd.points === null) {
        if (!doc.water || doc.water.piezometric_line === undefined || doc.water.piezometric_line === null) return doc;
        return { ...doc, water: omitKey(doc.water, 'piezometric_line') };
      }
      if (!isPointList(cmd.points)) return null;
      return { ...doc, water: { ...(doc.water ?? {}), piezometric_line: copyPoints(cmd.points) } };
    }
    case 'water/piezometric/add': {
      const list = doc.water?.piezometrics ?? [];
      if (piezometricIdError(cmd.id, list.map((p) => p.id)) !== null || !isPointList(cmd.line) || !isValidLine(cmd.line)) return null;
      return { ...doc, water: { ...(doc.water ?? {}), piezometrics: [...list, { id: cmd.id, line: copyPoints(cmd.line) }] } };
    }
    case 'water/piezometric/setLine': {
      const list = doc.water?.piezometrics ?? [];
      if (!list.some((p) => p.id === cmd.id) || !isPointList(cmd.line) || !isValidLine(cmd.line)) return null;
      return { ...doc, water: { ...(doc.water ?? {}), piezometrics: list.map((p) => (p.id === cmd.id ? { id: p.id, line: copyPoints(cmd.line) } : p)) } };
    }
    case 'water/piezometric/rename': {
      const list = doc.water?.piezometrics ?? [];
      if (!list.some((p) => p.id === cmd.id)) return null;
      if (cmd.to === cmd.id) return doc;
      if (piezometricIdError(cmd.to, list.filter((p) => p.id !== cmd.id).map((p) => p.id)) !== null) return null;
      // Cascada: los materiales y las variables probabilísticas que la usan siguen apuntando a la misma línea.
      const analysis = renameVariableTargets(doc.analysis, cmd.id, cmd.to);
      return {
        ...doc,
        water: { ...(doc.water ?? {}), piezometrics: list.map((p) => (p.id === cmd.id ? { ...p, id: cmd.to } : p)) },
        materials: renameMaterialRefs(doc.materials, 'piezometric', cmd.id, cmd.to),
        ...(analysis === doc.analysis ? {} : { analysis }),
      };
    }
    case 'water/piezometric/remove': {
      const list = doc.water?.piezometrics ?? [];
      if (!list.some((p) => p.id === cmd.id) || piezometricRemoveBlock(doc, cmd.id) !== null) return null;
      const rest = list.filter((p) => p.id !== cmd.id);
      const water = rest.length === 0 ? omitKey(doc.water ?? {}, 'piezometrics') : { ...(doc.water ?? {}), piezometrics: rest };
      return { ...doc, water };
    }
    case 'water/poreGrid/upsert': {
      const list = doc.water?.pore_grids ?? [];
      const g = cmd.grid;
      if (typeof g !== 'object' || g === null || !Array.isArray(g.points)) return null;
      if (cmd.index !== null && !inRange(cmd.index, list.length)) return null;
      if (poreGridIdError(g.id, list.filter((_, i) => i !== cmd.index).map((x) => x.id)) !== null) return null;
      if (checkPoreGridPoints(g.id, g.points, g.interpolation, g.outside).errors.length > 0) return null;
      const grid = { ...g, points: g.points.map((p): [number, number, number] => [p[0], p[1], p[2]]) };
      const before = cmd.index === null ? undefined : list[cmd.index];
      const pore_grids = cmd.index === null ? [...list, grid] : list.map((x, i) => (i === cmd.index ? grid : x));
      const materials = before !== undefined && before.id !== grid.id ? renameMaterialRefs(doc.materials, 'pore_grid', before.id, grid.id) : doc.materials;
      return { ...doc, water: { ...(doc.water ?? {}), pore_grids }, ...(materials === doc.materials ? {} : { materials }) };
    }
    case 'water/poreGrid/remove': {
      const list = doc.water?.pore_grids ?? [];
      if (!list.some((g) => g.id === cmd.id) || poreGridRemoveBlock(doc, cmd.id) !== null) return null;
      const rest = list.filter((g) => g.id !== cmd.id);
      return { ...doc, water: rest.length === 0 ? omitKey(doc.water ?? {}, 'pore_grids') : { ...(doc.water ?? {}), pore_grids: rest } };
    }
    case 'surface/set': {
      if (cmd.surface === null) return withAnalysis(doc, { surface: null });
      // Polilínea fija (F3.3): forma y finitud; el orden de x lo explica `validateLocal`, no el almacén.
      if (cmd.surface.type === 'polyline') {
        if (!Array.isArray(cmd.surface.points) || cmd.surface.points.length < 2 || !isPointList(cmd.surface.points)) return null;
        return withAnalysis(doc, { surface: { type: 'polyline', points: copyPoints(cmd.surface.points) } });
      }
      if (!allFinite(cmd.surface) || cmd.surface.type !== 'circle') return null;
      return withAnalysis(doc, { surface: { ...cmd.surface } });
    }
    case 'search/set': {
      if (
        cmd.search !== null &&
        (!allFinite(cmd.search) || cmd.search.type !== 'circular_entry_exit' || !isOptionalNonCircular(cmd.search.non_circular))
      ) {
        return null;
      }
      if (cmd.search === null) return withAnalysis(doc, { search: null });
      const nc = cmd.search.non_circular;
      return withAnalysis(doc, {
        search:
          nc && typeof nc === 'object'
            ? { ...cmd.search, non_circular: { ...nc, ...(nc.global && typeof nc.global === 'object' ? { global: { ...nc.global } } : {}) } }
            : { ...cmd.search },
      });
    }
    case 'analysis/patch': {
      if (typeof cmd.patch !== 'object' || cmd.patch === null || !allFinite(cmd.patch)) return null;
      const next = withAnalysis(doc, cmd.patch);
      const seismic = next.analysis.seismic;
      return seismic !== undefined && seismic !== null ? ensureV02(next) : next;
    }
    case 'slope/setDirection': {
      if (cmd.direction !== 'auto' && cmd.direction !== 'left_to_right' && cmd.direction !== 'right_to_left') return null;
      return { ...doc, slope: { ...(doc.slope ?? {}), direction: cmd.direction } };
    }
    case 'meta/patch': {
      if (typeof cmd.patch !== 'object' || cmd.patch === null) return null;
      return { ...doc, meta: mergePatch(doc.meta, cmd.patch) };
    }
    case 'units/set': {
      // Solo la etiqueta del sistema («SI», «imperial» u otra cadena que acepta el motor): los valores no se convierten.
      if (typeof cmd.units !== 'string' || cmd.units.trim() === '') return null;
      return { ...doc, units: cmd.units };
    }
    case 'units/convert': {
      // Convierte los valores (`state/units.ts`): longitudes, pesos unitarios, c, q y p. El FS no cambia.
      if (!isUnitSystem(cmd.units)) return null;
      return convertDocUnits(doc, cmd.units);
    }
    case 'seismic/set': {
      if (cmd.seismic === null) {
        if (doc.analysis.seismic === undefined) return doc;
        return { ...doc, analysis: omitKey(doc.analysis, 'seismic') };
      }
      if (!isFiniteNumber(cmd.seismic.kh) || !isFiniteNumber(cmd.seismic.kv)) return null;
      return ensureV02(withAnalysis(doc, { seismic: { kh: cmd.seismic.kh, kv: cmd.seismic.kv } }));
    }
    case 'loads/set': {
      if (!Array.isArray(cmd.loads) || !cmd.loads.every(isLoad)) return null;
      if (cmd.loads.length === 0 && doc.loads === undefined) return doc;
      const next: ModelDoc = { ...doc, loads: cmd.loads.map((l) => ({ ...l })) };
      return cmd.loads.length > 0 ? ensureV02(next) : next;
    }
    case 'load/upsert': {
      const loads = doc.loads ?? [];
      if (!isLoad(cmd.load)) return null;
      if (cmd.index !== null && !inRange(cmd.index, loads.length)) return null;
      const load = { ...cmd.load };
      const next = cmd.index === null ? [...loads, load] : loads.map((l, i) => (i === cmd.index ? load : l));
      return ensureV02({ ...doc, loads: next });
    }
    case 'load/remove': {
      const loads = doc.loads ?? [];
      if (!inRange(cmd.index, loads.length)) return null;
      return { ...doc, loads: loads.filter((_, i) => i !== cmd.index) };
    }
    // Refuerzos (v0.4, F4.11): `syncVersion` sube la versión a 0.4. Quitar el último no la baja (se recalcula al guardar).
    case 'reinforcement/upsert': {
      const list = doc.reinforcements ?? [];
      if (!isReinforcement(cmd.reinforcement)) return null;
      if (cmd.index !== null && !inRange(cmd.index, list.length)) return null;
      const reinforcement = copyReinforcement(cmd.reinforcement);
      const next = cmd.index === null ? [...list, reinforcement] : list.map((r, i) => (i === cmd.index ? reinforcement : r));
      return { ...doc, reinforcements: next };
    }
    case 'reinforcement/remove': {
      const list = doc.reinforcements ?? [];
      if (!inRange(cmd.index, list.length)) return null;
      return { ...doc, reinforcements: list.filter((_, i) => i !== cmd.index) };
    }
    case 'doc/replace':
    case 'doc/load': {
      if (typeof cmd.doc !== 'object' || cmd.doc === null) return null;
      return cmd.doc;
    }
  }
}

/** ¿Se puede aplicar el comando a este documento? (`false` = el reductor lo ignoraría por inválido). */
export function canApply(doc: ModelDoc, cmd: EditorCommand): boolean {
  return applyCommand(doc, cmd) !== null;
}

// ---------------------------------------------------------------------------------------------------------------
// Selección coherente con el documento
// ---------------------------------------------------------------------------------------------------------------

const NONE: Selection = { kind: 'none' };

/** ¿La selección apunta a un elemento que existe en el documento? */
export function isSelectionValid(sel: Selection, doc: ModelDoc): boolean {
  switch (sel.kind) {
    case 'none':
      return true;
    case 'vertex': {
      const region = doc.regions[sel.regionIndex];
      return region !== undefined && inRange(sel.vertexIndex, region.polygon.length);
    }
    case 'region':
      return inRange(sel.regionIndex, doc.regions.length);
    case 'material':
      return hasMaterial(doc, sel.materialId);
    case 'piezo_point':
      return inRange(sel.index, doc.water?.piezometric_line?.length ?? 0);
    case 'named_piezo_point':
      return inRange(sel.index, doc.water?.piezometrics?.find((p) => p.id === sel.id)?.line.length ?? 0);
    case 'pore_grid':
      return (doc.water?.pore_grids ?? []).some((g) => g.id === sel.id);
    case 'surface_circle': {
      // R10B-11: solo con un círculo; en una polilínea el elemento seleccionable es el vértice.
      const surface = doc.analysis.surface;
      return surface !== undefined && surface !== null && surface.type !== 'polyline';
    }
    case 'surface_vertex': {
      const surface = doc.analysis.surface;
      return surface !== undefined && surface !== null && surface.type === 'polyline' && inRange(sel.index, surface.points.length);
    }
    case 'search_range':
      return doc.analysis.search !== undefined && doc.analysis.search !== null;
    case 'load':
      return inRange(sel.index, doc.loads?.length ?? 0);
    case 'reinforcement':
    case 'reinforcement_end':
      return inRange(sel.index, doc.reinforcements?.length ?? 0);
  }
}

/** Reubica los índices de la selección tras insertar o quitar elementos; lo que desaparece pasa a `none`. */
function remapSelection(sel: Selection, cmd: EditorCommand, before?: ModelDoc): Selection {
  switch (cmd.type) {
    case 'region/remove':
      if (sel.kind === 'vertex' || sel.kind === 'region') {
        if (sel.regionIndex === cmd.regionIndex) return NONE;
        if (sel.regionIndex > cmd.regionIndex) return { ...sel, regionIndex: sel.regionIndex - 1 };
      }
      return sel;
    case 'vertex/remove':
      if (sel.kind === 'vertex' && sel.regionIndex === cmd.regionIndex) {
        if (sel.vertexIndex === cmd.vertexIndex) return { kind: 'region', regionIndex: sel.regionIndex };
        if (sel.vertexIndex > cmd.vertexIndex) return { ...sel, vertexIndex: sel.vertexIndex - 1 };
      }
      return sel;
    case 'vertex/insert':
      if (sel.kind === 'vertex' && sel.regionIndex === cmd.regionIndex && sel.vertexIndex > cmd.afterIndex) {
        return { ...sel, vertexIndex: sel.vertexIndex + 1 };
      }
      return sel;
    case 'load/remove':
      if (sel.kind === 'load') {
        if (sel.index === cmd.index) return NONE;
        if (sel.index > cmd.index) return { kind: 'load', index: sel.index - 1 };
      }
      return sel;
    case 'water/piezometric/rename':
      return sel.kind === 'named_piezo_point' && sel.id === cmd.id ? { ...sel, id: cmd.to } : sel;
    case 'water/poreGrid/upsert': {
      // Reemplazar una grilla con otro id (renombrar) mantiene la selección sobre ella.
      if (sel.kind !== 'pore_grid' || cmd.index === null) return sel;
      return before?.water?.pore_grids?.[cmd.index]?.id === sel.id ? { kind: 'pore_grid', id: cmd.grid.id } : sel;
    }
    case 'reinforcement/remove':
      if (sel.kind === 'reinforcement' || sel.kind === 'reinforcement_end') {
        if (sel.index === cmd.index) return NONE;
        if (sel.index > cmd.index) return { ...sel, index: sel.index - 1 };
      }
      return sel;
    default:
      return sel;
  }
}

function fixSelection(sel: Selection, doc: ModelDoc): Selection {
  return isSelectionValid(sel, doc) ? sel : NONE;
}

// ---------------------------------------------------------------------------------------------------------------
// Transiciones de estado
// ---------------------------------------------------------------------------------------------------------------

export function pushPast(past: readonly ModelDoc[], doc: ModelDoc): ModelDoc[] {
  const next = [...past, doc];
  return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
}

/**
 * Fija un nuevo documento: sube `revision`, deja el diagnóstico en `stale` (si ya se había calculado) y corrige la
 * selección. `pushHistory` indica si el documento anterior entra en `past` (falso dentro de un gesto y al deshacer).
 */
export function withDoc(
  state: EditorState,
  doc: ModelDoc,
  options: { history: EditorState['history']; selection?: Selection; file?: EditorState['file'] },
): EditorState {
  const revision = state.revision + 1;
  const diagnostics =
    state.diagnostics.status === 'idle' || state.diagnostics.status === 'stale'
      ? state.diagnostics
      : { ...state.diagnostics, status: 'stale' as const };
  const selection = fixSelection(options.selection ?? state.ui.selection, doc);
  return {
    ...state,
    doc,
    revision,
    history: options.history,
    file: options.file ?? state.file,
    diagnostics,
    ui: selection === state.ui.selection ? state.ui : { ...state.ui, selection },
  };
}

function reduceCommand(state: EditorState, cmd: EditorCommand): EditorState {
  const { next, refusal } = evaluateCommand(state.doc, cmd);
  if (next === null) {
    // MB-E33.9 y MB-E33.10: un cambio que rompe la protección del muro no es un comando inválido cualquiera: el usuario debe saber por qué no pasó.
    if (cmd.type === 'material/upsert' && isMaterial(cmd.material) && isProtectedMaterialChange(state.doc, cmd.material)) {
      return { ...state, refusal: { n: (state.refusal?.n ?? 0) + 1, text: protectedChangeText(state.doc, cmd.material) } };
    }
    return refusal === undefined ? state : { ...state, refusal: { n: (state.refusal?.n ?? 0) + 1, text: refusal } };
  }
  if (cmd.type === 'doc/load') {
    // Otro documento: el historial y el gesto del anterior no le pertenecen (Ctrl+Z no debe mezclar modelos, R7-08).
    // No se marca como guardado: quien carga lo decide (`markSaved`; un borrador recuperado sigue sin guardar).
    // Cambia la época: el trazo a medias del lienzo pertenece al modelo anterior y se descarta (A-01).
    const loaded = withDoc({ ...state, gesture: null }, next, {
      history: { past: [], future: [] },
      selection: NONE,
      file: { name: cmd.fileName, savedRevision: state.file.savedRevision },
    });
    return { ...loaded, docEpoch: state.docEpoch + 1, ui: { ...loaded.ui, tracePoints: 0 } };
  }
  const isReplace = cmd.type === 'doc/replace';
  if (!isReplace && (next === state.doc || deepEqual(next, state.doc))) return state;
  const history: EditorState['history'] = state.gesture
    ? state.history
    : { past: pushPast(state.history.past, state.doc), future: [] };
  if (isReplace) {
    const revision = state.revision + 1;
    const replaced = withDoc(state, next, {
      history,
      selection: NONE,
      file: { name: cmd.fileName, savedRevision: cmd.fileName !== null ? revision : state.file.savedRevision },
    });
    return { ...replaced, docEpoch: state.docEpoch + 1, ui: { ...replaced.ui, tracePoints: 0 } };
  }
  const applied = withDoc(state, next, { history, selection: remapSelection(state.ui.selection, cmd, state.doc) });
  const text = cmd.type === 'region/setMaterial' ? wallReassignText(state.doc, next, cmd.regionIndex) : null;
  return text === null ? applied : { ...applied, announcement: { n: (state.announcement?.n ?? 0) + 1, text } };
}

/**
 * MB-E33.10.g y MB-E33.11.a: el anuncio de reasignar la región del muro a otro material (sigue permitido): el muro sale del modelo y el FS es el del otro
 * material. Si el muro sigue en otras regiones, las que quedan con **cualquier** material protegido (no solo el mismo id: R-Q-01), el anuncio las nombra con su
 * material y no afirma que ya no está. `null` si la región no era el muro o el material nuevo también es protegido.
 */
function wallReassignText(before: ModelDoc, after: ModelDoc, regionIndex: number): string | null {
  const was = before.regions[regionIndex]?.material;
  const now = after.regions[regionIndex]?.material;
  if (was === undefined || now === undefined || was === now) return null;
  const wall = before.materials.find((m) => m.id === was);
  const target = after.materials.find((m) => m.id === now);
  if (wall === undefined || target === undefined || !isRigidMaterial(wall, before.units, before.materials) || isRigidMaterial(target, after.units, after.materials)) return null;
  const rest = after.regions.flatMap((r, i) => {
    const m = after.materials.find((x) => x.id === r.material);
    return i !== regionIndex && m !== undefined && isRigidMaterial(m, after.units, after.materials) ? [`${i + 1} («${m.name}»)`] : [];
  });
  if (rest.length === 0) return `La región del muro quedó con «${target.name}»: el muro ya no está en el modelo y el FS es el de ese material.`;
  return `La región ${regionIndex + 1} quedó con «${target.name}»: el muro sigue en el modelo en ${rest.length === 1 ? 'la región' : 'las regiones'} ${rest.join(', ')}.`;
}

function snapPatchValid(patch: Partial<EditorUi['snap']>): boolean {
  if (typeof patch !== 'object' || patch === null) return false;
  if (patch.vertex !== undefined && typeof patch.vertex !== 'boolean') return false;
  if (patch.axis !== undefined && typeof patch.axis !== 'boolean') return false;
  if (patch.gridStep !== undefined && patch.gridStep !== null && !(isFiniteNumber(patch.gridStep) && patch.gridStep > 0)) return false;
  if (patch.radiusPx !== undefined && !(isFiniteNumber(patch.radiusPx) && patch.radiusPx > 0)) return false;
  return true;
}

function reduceUi(state: EditorState, action: UiAction): EditorState {
  switch (action.type) {
    case 'ui/select': {
      if (!isSelectionValid(action.selection, state.doc) || deepEqual(action.selection, state.ui.selection)) return state;
      return { ...state, ui: { ...state.ui, selection: action.selection } };
    }
    case 'ui/tool': {
      if (action.tool !== 'select' && action.tool !== 'add_vertex' && action.tool !== 'draw_region' && action.tool !== 'split_region' && action.tool !== 'draw_reinforcement' && action.tool !== 'pan') return state;
      return action.tool === state.ui.tool ? state : { ...state, ui: { ...state.ui, tool: action.tool } };
    }
    case 'ui/viewport': {
      const a = action.viewport;
      const b = state.ui.viewport;
      if (a === b || deepEqual(a, b)) return state;
      if (a !== null && !allFinite(a)) return state;
      return { ...state, ui: { ...state.ui, viewport: a } };
    }
    case 'ui/trace': {
      const n = Number.isInteger(action.points) && action.points >= 0 ? action.points : 0;
      return n === state.ui.tracePoints ? state : { ...state, ui: { ...state.ui, tracePoints: n } };
    }
    case 'ui/snap': {
      if (!snapPatchValid(action.patch)) return state;
      const snap = mergePatch(state.ui.snap, action.patch) as EditorUi['snap'];
      return deepEqual(snap, state.ui.snap) ? state : { ...state, ui: { ...state.ui, snap } };
    }
  }
}

/** Reductor principal. Función pura: no muta `state` ni `action`. */
export function reduce(state: EditorState, action: EditorCommand | UiAction): EditorState {
  return action.type.startsWith('ui/') ? reduceUi(state, action as UiAction) : reduceCommand(state, action as EditorCommand);
}

// ---------------------------------------------------------------------------------------------------------------
// Gestos
// ---------------------------------------------------------------------------------------------------------------

/** Abre un gesto. Si ya hay uno abierto se ignora (conserva el primero). */
export function beginGesture(state: EditorState, label: string): EditorState {
  return state.gesture ? state : { ...state, gesture: { label, before: state.doc } };
}

/** Cierra el gesto: una sola entrada de historial (`before`) si el documento cambió. */
export function endGesture(state: EditorState): EditorState {
  const gesture = state.gesture;
  if (!gesture) return state;
  if (gesture.before === state.doc || deepEqual(gesture.before, state.doc)) return { ...state, gesture: null };
  return { ...state, gesture: null, history: { past: pushPast(state.history.past, gesture.before), future: [] } };
}

/** Cancela el gesto y restaura el documento previo. No deja rastro en el historial. */
export function cancelGesture(state: EditorState): EditorState {
  const gesture = state.gesture;
  if (!gesture) return state;
  if (gesture.before === state.doc) return { ...state, gesture: null };
  const restored = withDoc({ ...state, gesture: null }, gesture.before, { history: state.history });
  return restored;
}

/** Marca la revisión actual como guardada (`file.savedRevision`). Opcionalmente fija el nombre del archivo. */
export function markSaved(state: EditorState, fileName?: string | null): EditorState {
  const name = fileName === undefined ? state.file.name : fileName;
  if (state.file.savedRevision === state.revision && state.file.name === name) return state;
  return { ...state, file: { name, savedRevision: state.revision } };
}
