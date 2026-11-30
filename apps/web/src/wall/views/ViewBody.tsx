// Cuerpo de una vista del muro (MB-P1U2): es el contenedor que se desplaza dentro del panel `ua-view` (que WallApp monta). Si
// desborda, recibe `role=region`, `tabIndex=0` y su nombre accesible (axe `scrollable-region-focusable`), igual que las tablas.

import { useRef, type ReactNode } from 'react';
import { useScrollable } from '../scrollable';

export function ViewBody({ name, testId, children }: { name: string; testId: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollable = useScrollable(ref);
  return (
    <div
      ref={ref}
      className="ua-scroll wall-view-body"
      data-testid={testId}
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? name : undefined}
      tabIndex={scrollable ? 0 : undefined}
    >
      {children}
    </div>
  );
}
