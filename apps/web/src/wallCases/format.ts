// Números de la tabla «Verificación» de los casos de muro. El publicado y los porcentajes salen de `ui/checkNumbers.ts` (los
// mismos del talud); lo calculado se muestra con cinco cifras significativas, para ver de dónde sale la diferencia.

import { formatCheckPercent, formatPublished } from '../ui/checkNumbers';

export { formatCheckPercent, formatPublished };

const calculated = new Intl.NumberFormat('es', { maximumSignificantDigits: 5 });

export function formatCalculated(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return calculated.format(value);
}

/** La diferencia relativa en %, con signo («+0,29», «−0,07»). `null`: «—». */
export function formatDifference(diffRel: number | null): string {
  if (diffRel === null || !Number.isFinite(diffRel)) return '—';
  const text = formatCheckPercent(diffRel * 100);
  return diffRel > 0 && !text.startsWith('-') && text !== '0' ? `+${text}` : text;
}
