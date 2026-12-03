// Costo de `search_per_sample` en la web (M2-WB, F9.8): cada muestra repite la búsqueda completa del documento, así que el motor (que no pone
// tope) puede tardar minutos. La web topa N en 200, avisa antes de calcular con la estimación (tiempo de una búsqueda determinista × N) y deja
// «Cancelar cálculo» (el `cancel()` del cliente) mientras corre. Lógica pura: se prueba en Node; `EditorApp` la usa antes de «Calcular».

import type { Model } from '../engine/types';
import type { ModelDoc } from '../editor/types';
import { saveOgsJson } from '../io/ogsJson';

/** Tope de muestras de «Búsqueda en cada muestra» en la web (F9.8). */
export const SEARCH_PER_SAMPLE_CAP = 200;
/** Muestras por omisión del motor cuando `samples` no viene (F9.4). */
const DEFAULT_SAMPLES = 1000;

/** Las muestras pedidas si el documento usa `search_per_sample` con Monte Carlo o LHS; `null` si no (otro modo, Taylor o sin bloque). */
export function searchPerSampleSamples(model: Pick<Model, 'analysis'>): number | null {
  const rel = model.analysis.probabilistic?.reliability;
  if (!rel || rel.method === 'taylor' || rel.mode !== 'search_per_sample') return null;
  return typeof rel.samples === 'number' ? rel.samples : DEFAULT_SAMPLES;
}

/** Mensaje de bloqueo cuando N supera el tope; vacío si no lo supera. */
export function capMessage(samples: number): string {
  return samples > SEARCH_PER_SAMPLE_CAP
    ? `«Búsqueda en cada muestra» admite como máximo ${SEARCH_PER_SAMPLE_CAP} muestras en la web: el documento pide ${samples}, y cada muestra repite la búsqueda completa. Baje las muestras a ${SEARCH_PER_SAMPLE_CAP} o menos, o use «Superficie fija».`
    : '';
}

/** El texto `.ogs.json` que se enviaría al motor (el de «Calcular»). Está aquí porque `EditorApp` no debe llamar a `saveOgsJson` (R16B-01: Guardar va por `saveDocument`). */
export function engineJson(doc: ModelDoc): string {
  return saveOgsJson(doc);
}

/** El texto del documento sin `analysis.probabilistic`: el análisis determinista cuyo tiempo mide la estimación. */
export function deterministicJson(json: string): string {
  const doc = JSON.parse(json) as { analysis?: Record<string, unknown> };
  if (doc.analysis) delete doc.analysis.probabilistic;
  return JSON.stringify(doc);
}

/** Estimación en ms: lo que tarda el análisis determinista completo (búsqueda de cada método) por el número de muestras. */
export function estimateMs(deterministicMs: number, samples: number): number {
  return Math.max(0, deterministicMs) * samples;
}

/** «unos 45 s», «unos 3 min 20 s», «menos de 1 s». */
export function durationText(ms: number): string {
  if (!Number.isFinite(ms) || ms < 1000) return 'menos de 1 s';
  const total = Math.round(ms / 1000);
  if (total < 60) return `unos ${total} s`;
  const min = Math.floor(total / 60);
  const sec = total % 60;
  return min >= 60 ? `unos ${Math.floor(min / 60)} h ${min % 60} min` : `unos ${min} min${sec ? ` ${sec} s` : ''}`;
}

export interface CostNotice {
  title: string;
  message: string;
}

/** Aviso de costo con la estimación. `deterministicMs` es el tiempo medido de una búsqueda determinista (todos los métodos). */
export function costNotice(deterministicMs: number, samples: number): CostNotice {
  const total = estimateMs(deterministicMs, samples);
  return {
    title: 'Búsqueda en cada muestra: costo del cálculo',
    message:
      `Cada una de las ${samples} muestras repite la búsqueda completa de la superficie crítica. Una búsqueda determinista tarda ${durationText(deterministicMs)} ` +
      `(medida ahora en este equipo), así que el cálculo tardará ${durationText(total)}. ` +
      'Mientras corre, «Cancelar cálculo» lo detiene y conserva el resultado anterior.',
  };
}

export interface SearchGuardDeps {
  /** Documento actual, con su texto `.ogs.json` y sus muestras (`searchPerSampleSamples`). */
  json: string;
  samples: number;
  /** Corre el motor sobre un texto (el del cliente): solo se usa para medir una búsqueda determinista. */
  analyze: (json: string) => Promise<{ elapsed_ms: number }>;
  /** Diálogo de confirmación de la aplicación: `true` si el usuario sigue. */
  confirm: (options: { title: string; message: string; confirmLabel: string }) => Promise<boolean>;
  /** Aviso en pantalla (`notify('aviso', …)`). */
  warn: (text: string) => void;
  /** El documento tiene errores de la validación local (E19d.9, R-U-06): el cálculo normal los informa; no se mide ni se pregunta el costo de una búsqueda que no va a correr. */
  localErrors?: boolean;
  /** Se llama con `true` cuando empieza la medición determinista y con `false` cuando termina (por éxito, error o cancelación), para deshabilitar «Calcular» y ofrecer «Cancelar cálculo». */
  onMeasuring?: (measuring: boolean) => void;
}

/**
 * Qué hacer antes de calcular un documento con `search_per_sample`: `stop` si N pasa el tope (con el aviso) o si el usuario cancela el aviso de
 * costo; `go` si sigue. Si la medición falla (modelo inválido, motor caído, cálculo cancelado) no se decide aquí: `go`, y el cálculo normal
 * informa el error con su camino de siempre (o, tras una cancelación, queda sin hacer nada porque el cliente ya rechazó lo pendiente).
 */
export async function guardSearchPerSample(d: SearchGuardDeps): Promise<'go' | 'stop'> {
  // Un modelo inválido se rechaza con su error local: preguntar el costo de una búsqueda que no va a correr confunde (R-U-06).
  if (d.localErrors) return 'go';
  const blocked = capMessage(d.samples);
  if (blocked) {
    d.warn(blocked);
    return 'stop';
  }
  let ms: number;
  d.onMeasuring?.(true);
  try {
    ms = (await d.analyze(deterministicJson(d.json))).elapsed_ms;
  } catch (error) {
    return error instanceof Error && error.name === 'EngineCancelledError' ? 'stop' : 'go';
  } finally {
    d.onMeasuring?.(false);
  }
  const notice = costNotice(ms, d.samples);
  return (await d.confirm({ ...notice, confirmLabel: 'Calcular' })) ? 'go' : 'stop';
}
