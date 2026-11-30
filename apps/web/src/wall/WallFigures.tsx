import { useEffect, useRef, useState } from 'react';
import { PressureDiagram } from './figures/PressureDiagram';
import { FigureBoundary } from './figures/FigureBoundary';
import { SectionDrawing } from './figures/SectionDrawing';
import { pressureFigureInput, sectionFigureInput } from './figureInputs';
import { figureWidthPx } from './figureWidth';
import type { Doc } from './form';
import type { WallReport } from './types';

/**
 * Figuras a escala de la Parte 1 (MB-WD), dentro del hueco `<section data-figures>` de la página: el diagrama aparente y
 * la sección del diseño. El ancho lo marca el contenedor (ResizeObserver); las cuentas están en figureInputs.ts.
 */
export function WallFigures({ report, doc }: { report: WallReport; doc: Doc }) {
  const ref = useRef<HTMLElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (measured !== undefined) setWidth(measured);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const pressure = pressureFigureInput(report, doc);
  const section = sectionFigureInput(report, doc);
  const maxWidthPx = figureWidthPx(width);

  return (
    <section ref={ref} data-figures className="wall-figures" aria-label="Figuras a escala">
      {pressure ? (
        <FigureBoundary name="diagrama aparente">
          <PressureDiagram input={pressure} />
        </FigureBoundary>
      ) : null}
      {section ? (
        <FigureBoundary name="sección del muro">
          <SectionDrawing input={section} maxWidthPx={maxWidthPx} />
        </FigureBoundary>
      ) : null}
    </section>
  );
}
