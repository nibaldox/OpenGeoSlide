// Filas de la tabla de mapeo de los dos puentes (talud → muro, MB-E24, y muro → talud, MB-E27): el estado de cada dato, sus
// rótulos y los formatos de número que comparten. Lógica pura, sin React ni WASM, y sin importar nada del código del muro ni
// del editor: la usan el módulo de cada puente y el componente de la tabla.

/** Material de la región rígida del muro (MB-E27.2) y los ids con que el puente muro → talud la crea: el puente talud → muro la reconoce (MB-E31.9). */
export const RIGID_NAME = 'Muro (región rígida)';
export const RIGID_IDS: readonly string[] = ['muro-rigido', 'muro-rigido-bajo-fondo'];
export type BridgeStatus = 'copy' | 'convert' | 'skip' | 'block';

/** Rótulos del estado de una fila. */
export const STATUS_LABELS: Readonly<Record<BridgeStatus, string>> = {
  copy: 'Se copia',
  convert: 'Se convierte',
  skip: 'No se traslada',
  block: 'Bloquea',
};

/**
 * Una fila de la tabla de mapeo. `slope` y `wall` son los valores del talud y del muro; el orden de las columnas lo fija la
 * tabla (`BridgeTable`): «En el talud» y «En el muro» hacia el muro, y al revés hacia el talud.
 */
export interface BridgeRow {
  id: string;
  /** «Dato»: el dato de origen, con su rótulo. */
  datum: string;
  /** Su valor en el talud (vacío si no lo hay). */
  slope: string;
  /** Su valor en el muro (vacío si no hay campo). */
  wall: string;
  status: BridgeStatus;
  /** La regla de la conversión, o el motivo de «No se traslada» y de «Bloquea». `null` en «Se copia». */
  note: string | null;
  /** Puntero o ruta del campo de origen al que lleva «Ir al campo» (solo en «Bloquea»). */
  goTo: string | null;
}

/** Número con coma decimal y `d` decimales: «10,00». */
export function es(n: number, d = 2): string {
  const v = Math.abs(n) < 0.5 * 10 ** -d ? 0 : n;
  return v.toFixed(d).replace('.', ',').replace('-', '−');
}

/** Redondea a 6 decimales: quita el ruido de coma flotante de las diferencias de cotas. */
export function clean(n: number): number {
  return Number(n.toFixed(6));
}

export function count(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}
