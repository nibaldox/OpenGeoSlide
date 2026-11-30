// Conmutador de herramientas de la web (MB-E1): `?herramienta=muros` abre el diseño de muros; `?bench=1`, la página
// de benchmark de siempre; lo demás, el editor. Función pura: `main.tsx` le pasa `window.location.search`.

export type WebTool = 'muros' | 'bench' | 'editor';

export function toolFromSearch(search: string): WebTool {
  const params = new URLSearchParams(search);
  if (params.get('herramienta') === 'muros') return 'muros';
  if (params.get('bench') === '1') return 'bench';
  return 'editor';
}
