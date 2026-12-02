// CSV de los resultados probabilísticos (M2-WB, F9.8): la sensibilidad (`probabilistic.sensitivity`) y, con `store_samples`, las muestras.
// Mismas convenciones que los demás CSV de la web (`io/csv.ts`): RFC 4180 con CRLF, números sin redondeo y con punto, textos protegidos contra
// fórmulas y la columna `unidades`. Sin el bloque probabilístico no se llama: los CSV existentes no cambian.

import { csvUnits, toCsv, type CsvCell } from '../io/csv';
import type { ProbabilisticReport } from '../engine/types';

/** ¿Hay sensibilidad que exportar? */
export function hasSensitivity(prob: ProbabilisticReport | undefined): boolean {
  return Boolean(prob?.sensitivity && prob.sensitivity.results.some((r) => r.variables.length > 0));
}

/** ¿Algún método trae las muestras (`store_samples`)? */
export function hasSamples(prob: ProbabilisticReport | undefined): boolean {
  return Boolean(prob?.reliability?.results.some((r) => r.samples && r.samples.fos.length > 0));
}

/**
 * Sensibilidad: una fila por método, variable y punto del barrido. `fs` vacío (y la `causa` del motor) donde el método no convergió; las
 * columnas del tornado (`fs_extremo_bajo`, `fs_extremo_alto`, `oscilacion`) se repiten en cada fila de su variable, vacías si un extremo no
 * convergió. La unidad de la variable no va aparte: `valor` está en la unidad del campo apuntado (la del modelo, columna `unidades`).
 */
export function sensitivityCsv(prob: ProbabilisticReport, units?: string | null): string {
  const u = csvUnits(units);
  const rows: CsvCell[][] = [];
  for (const m of prob.sensitivity?.results ?? []) {
    for (const v of m.variables) {
      v.values.forEach((value, i) => {
        rows.push([m.method, v.variable, i + 1, value, v.fos[i] ?? null, v.failure[i] ?? null, v.fos_at_low, v.fos_at_high, v.swing, u.label]);
      });
    }
  }
  return toCsv(['metodo', 'variable', 'punto', 'valor', 'fs', 'causa', 'fs_extremo_bajo', 'fs_extremo_alto', 'oscilacion', 'unidades'], rows);
}

/**
 * Muestras (solo con `store_samples`): una fila por muestra, con el valor de cada variable (las mismas muestras para todos los métodos),
 * y por cada método su `fs_<método>`, el `estado_<método>` (`valida` o `fallida`) y la `causa_<método>` de las fallidas.
 */
export function samplesCsv(prob: ProbabilisticReport, units?: string | null): string {
  const u = csvUnits(units);
  const withSamples = (prob.reliability?.results ?? []).filter((r) => r.samples && r.samples.fos.length > 0);
  const first = withSamples[0]?.samples;
  if (!first) return toCsv(['muestra', 'unidades'], [], {});
  const header = ['muestra', ...first.variables, ...withSamples.flatMap((m) => [`fs_${m.method}`, `estado_${m.method}`, `causa_${m.method}`]), 'unidades'];
  const rows: CsvCell[][] = first.values.map((values, k) => [
    k + 1,
    ...values,
    ...withSamples.flatMap((m) => {
      const s = m.samples!;
      const fos = s.fos[k] ?? null;
      return [fos, fos === null ? 'fallida' : 'valida', s.failure[k] ?? null];
    }),
    u.label,
  ]);
  return toCsv(header, rows);
}
