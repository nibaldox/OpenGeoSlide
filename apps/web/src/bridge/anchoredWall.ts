// Integración mínima del puente muro anclado 0.3 → talud 0.10 (MB3-D2, paso 3): `bridgeAnchoredWall(doc, report, options)` devuelve el talud, las notas
// y, si se pide, el cortante requerido (E6 D-3 y D-4). Lógica pura, sin React ni WASM: el motor entra por `evaluate` (ver `requiredShear03.ts`).
//
// Solo la usa `WallToSlopeDialog03` (MB3-E, chunk diferido que `wall/anchored/module.ts` pide al abrir «Revisar la estabilidad global»); ningún otro módulo de la aplicación importa
// este archivo (`anchoredWall.inert.test.ts` lo vigila), así que no entra en el JS inicial de la página de muros ni en el chunk de la 0.3.
//
// Qué cambia el cortante (E6 D-3: «sin capacidad dada, el puente no inventa una»):
//   - con `wall.shear_capacity` en el documento o `shear_capacity` en las opciones, el talud lleva esa capacidad (`shear.source: 'given'`); si además se
//     pide el cálculo, el cortante requerido se informa aparte (`required_shear`) y el talud no cambia;
//   - sin capacidad y con el cálculo pedido (`required_shear`), el talud lleva el cortante requerido (`shear.source: 'required'`) y `meta.notes` lo rotula como
//     requerido, no como una capacidad del muro. Con `unreachable` no hay valor que poner: `slope` es `null`, y `required_shear` trae el FS máximo y la traza;
//   - sin capacidad y sin cálculo: `BridgeError` («wall.shear_capacity: falta; calcule el cortante requerido»).
//
// Cómo la llama el diálogo «Revisar la estabilidad global» de MB3-E (`wallEngine` es el WASM de muros de `wall/wasm.ts`, en el hilo principal):
//
//   const report = JSON.parse(await wallEngine.design(JSON.stringify(wallDocument(doc))));   // el informe, sobre el documento que entiende el motor
//   const controller = new AbortController();                  // el botón «Cancelar» del diálogo
//   const client = new EngineClient(() => new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' }));
//                                                              // cliente propio: cancelar termina SU worker, no el del editor
//   const out = await bridgeAnchoredWall(doc, report, {
//     embedment, material_overrides, strength, bond_basis, extent, search,        // lo que elige el diálogo (opciones de `slopeFromWall`)
//     required_shear: {                                         // solo al pulsar «Calcular el cortante requerido»; no es automático
//       evaluate: clientEvaluator(client, controller.signal),   // cada evaluación corre en el worker
//       fs_target,                                              // editable, 1,3 por omisión
//       signal: controller.signal,
//       onProgress: (p) => setProgress(p),                      // `p.evaluation`, `p.phase`, `p.shear`, `p.fs`: una vez por evaluación
//     },
//   });
//   // out.slope → el editor lo abre (`null` si ningún cortante basta); out.notes → el aviso del diálogo; out.shear → «dado» o «requerido»;
//   // out.required_shear → el estado, la traza, las corridas por fase y los segundos por fase. `client.dispose()` al cerrar el diálogo.
//
// REQUISITO PARA MB3-E: el diálogo debe usar un `EngineClient` propio, nunca `getEngineClient()`. `clientEvaluator(client, signal)` cancela con
// `client.cancel()`, y `EngineClient.cancel()` termina el worker (y crea otro): con el cliente compartido del editor, «Cancelar» el cálculo del cortante
// mataría el análisis que el editor tenga en curso. Cree el cliente al abrir el diálogo (ver el ejemplo de arriba) y llame a `client.dispose()` al
// cerrarlo. `clientEvaluator` recibe el cliente por inyección; `anchoredWall.ownClient.test.ts` lo fija.
//
// Los errores: `ModelError` (documento 0.3 inválido) y `BridgeError` (datos que faltan, diseño no factible, un fallo del motor) son mensajes para mostrar;
// `BridgeCancelledError` es que el usuario canceló.

import type { Model } from '../engine/types';
import { DEFAULT_F_MAX, DEFAULT_FS_TARGET, requiredShear, type Evaluate, type RequiredShearOptions, type RequiredShearProgress, type RequiredShearResult } from './requiredShear03';
import { slopeFromWallWithNotes, type SlopeFromWallOptions } from './wallToSlope03';

/** El pedido del cortante requerido: el objetivo (editable), la búsqueda, la cancelación y el progreso. */
export interface RequiredShearRequest extends Pick<RequiredShearOptions, 'tol' | 'start' | 'f_max' | 'signal'> {
  /** Corre un talud con el motor de taludes, en el worker (`clientEvaluator`). */
  evaluate: Evaluate;
  /** FS objetivo del cortante requerido (E6 D-4): 1,3 por omisión. */
  fs_target?: number;
  onProgress?: (progress: RequiredShearProgress) => void;
}

export interface BridgeAnchoredWallOptions extends SlopeFromWallOptions {
  /** Si se pide, calcula el cortante requerido (en dos fases, con `evaluate`). Sin esto no se llama al motor. */
  required_shear?: RequiredShearRequest | null;
}

/** El cortante que lleva el talud: el dado (documento u opciones) o el requerido (calculado). */
export interface ShearUsed {
  value: number;
  source: 'given' | 'required';
}

export interface BridgeAnchoredWallResult {
  /** El talud 0.10; `null` si se pidió el cortante requerido, no había capacidad dada y ningún cortante basta (`unreachable`). */
  slope: Model | null;
  /** Los avisos del puente (bulbos en estratos sin adherencia, el rótulo del cortante requerido, …), para mostrar. */
  notes: string[];
  /** El cortante que lleva el talud, o `null` si no hay talud. */
  shear: ShearUsed | null;
  /** El resultado del cálculo si se pidió (`ok`, `already_met` o `unreachable`), con la traza y los tiempos por fase; `null` si no. */
  required_shear: RequiredShearResult | null;
}

/** Un número con coma decimal y hasta dos decimales: «130,47». */
const es = (n: number): string => String(Number(n.toFixed(2))).replace('.', ',');

function label(result: RequiredShearResult, target: number, fMax: number): string {
  if (result.status === 'already_met') {
    return `El talud ya cumple FS ≥ ${es(target)} sin el muro: el cortante requerido es 0 (el muro no aporta cortante en este talud).`;
  }
  if (result.status === 'unreachable') {
    return (
      `Ningún cortante basta: con hasta ${es(fMax)} kN/m el FS máximo es ${es(result.fs)}, menor que ${es(target)}. La superficie crítica no depende del cortante del muro ` +
      '(por ejemplo, pasa bajo su pie): revise el empotramiento.'
    );
  }
  return (
    `Cortante del muro: ${es(result.shear!)} kN/m, el requerido para FS ≥ ${es(target)} (resultado del cálculo con el motor de taludes, tolerancia ${es(result.tol)} kN/m); ` +
    'no es una capacidad dada del muro.'
  );
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * El talud 0.10 de la estabilidad global de un muro `anchored_wall` 0.3, con las notas y, si se pide, el cortante requerido. `doc` es el documento
 * 0.3 y `report` el informe del muro sobre `wallDocument(doc)`. Ver el encabezado del archivo para qué lleva el talud según haya o no capacidad dada.
 */
export async function bridgeAnchoredWall(doc: unknown, report: unknown, options: BridgeAnchoredWallOptions = {}): Promise<BridgeAnchoredWallResult> {
  const { required_shear: request, ...bridge } = options;
  const wall = isRec(doc) && isRec(doc.wall) ? doc.wall : {};
  const given = (bridge.shear_capacity ?? null) !== null || (wall.shear_capacity ?? null) !== null;
  const { shear_capacity: _unused, ...withoutShear } = bridge;
  void _unused;

  let required: RequiredShearResult | null = null;
  let target = DEFAULT_FS_TARGET;
  let fMax = DEFAULT_F_MAX;
  if (request) {
    const { evaluate, fs_target, onProgress, signal, tol, start, f_max } = request;
    target = fs_target ?? DEFAULT_FS_TARGET;
    fMax = f_max ?? DEFAULT_F_MAX;
    required = await requiredShear(doc, report, target, evaluate, {
      ...withoutShear,
      ...(tol !== undefined ? { tol } : {}),
      ...(start !== undefined ? { start } : {}),
      ...(f_max !== undefined ? { f_max } : {}),
      ...(signal !== undefined ? { signal } : {}),
      ...(onProgress !== undefined ? { onProgress } : {}),
    });
  }

  if (given || required === null) {
    // sin capacidad y sin cálculo pedido, `slopeFromWallWithNotes` lanza el BridgeError del puente («wall.shear_capacity: falta; calcule el cortante requerido»)
    const { slope, notes } = slopeFromWallWithNotes(doc, report, bridge);
    const value = (slope.reinforcements![0] as { force: number }).force;
    if (required !== null) {
      notes.push(
        required.status === 'unreachable'
          ? label(required, target, fMax)
          : `Cortante requerido para FS ≥ ${es(target)}: ${es(required.shear!)} kN/m; el talud lleva la capacidad dada (${es(value)} kN/m).`,
      );
    }
    return { slope, notes, shear: { value, source: 'given' }, required_shear: required };
  }

  const text = label(required, target, fMax);
  if (required.status === 'unreachable') {
    const { notes } = slopeFromWallWithNotes(doc, report, { ...withoutShear, shear_capacity: 0 });
    return { slope: null, notes: [...notes, text], shear: null, required_shear: required };
  }
  const { slope, notes } = slopeFromWallWithNotes(doc, report, { ...withoutShear, shear_capacity: required.shear! });
  const meta = slope.meta as { notes?: string };
  meta.notes = [meta.notes, text].filter(Boolean).join(' ');
  return { slope, notes: [...notes, text], shear: { value: required.shear!, source: 'required' }, required_shear: required };
}
