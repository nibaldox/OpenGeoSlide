// Si la ventana cumple una consulta de medios (p. ej. «(min-width: 1200px)»), en vivo. Lo usa el lienzo del muro para
// decidir el HUD compacto y la disposición de las dos figuras del berlinés (MB-P1U2). Sin `matchMedia`: `false`.

import { useEffect, useState } from 'react';

function matchesNow(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => matchesNow(query));
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mql = window.matchMedia(query);
    const onChange = (): void => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
