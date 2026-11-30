// Aviso de «Calcular» con datos obligatorios que faltan (MB-E23, punto 3): va en el área de mensajes del Lienzo, donde
// antes iba el error del motor. Lista los rótulos agrupados por paso (los del formulario, en su orden) y lleva a
// «Ir al primer dato que falta». Su texto de estado es la región viva: se anuncia al aparecer. Solo pinta.

import { useRef } from 'react';
import { Sub } from '../labels';
import type { MissingField } from '../state/steps';
import { useScrollable } from '../scrollable';
import './missing.css';

interface StepGroup {
  step: string;
  stepLabel: string;
  items: MissingField[];
}

/** Los campos agrupados por paso, en el orden en que aparecen (un paso, un grupo). */
export function groupByStep(missing: readonly MissingField[]): StepGroup[] {
  const groups: StepGroup[] = [];
  for (const field of missing) {
    const last = groups[groups.length - 1];
    if (last && last.step === field.step) last.items.push(field);
    else groups.push({ step: field.step, stepLabel: field.stepLabel, items: [field] });
  }
  return groups;
}

/** Texto del encabezado: «Faltan 8 datos para calcular:» o «Falta 1 dato para calcular:». */
export function missingHeadingText(count: number): string {
  return count === 1 ? 'Falta 1 dato para calcular:' : `Faltan ${count} datos para calcular:`;
}

export function MissingNotice({ missing, onGoToFirst }: { missing: readonly MissingField[]; onGoToFirst: () => void }) {
  const groups = groupByStep(missing);
  // Con muchos campos el aviso se desplaza dentro del hueco del Lienzo: si desborda, es una región enfocable con nombre.
  const ref = useRef<HTMLDivElement>(null);
  const scrollable = useScrollable(ref);
  return (
    <div
      ref={ref}
      className="wall-missing"
      data-testid="wall-missing"
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? 'Datos que faltan para calcular' : undefined}
      tabIndex={scrollable ? 0 : undefined}
    >
      <p className="wall-missing-title" role="status">
        {missingHeadingText(missing.length)}
      </p>
      <button type="button" className="gs-btn wall-missing-go" onClick={onGoToFirst}>
        Ir al primer dato que falta
      </button>
      {groups.map((group) => (
        <div key={group.step} className="wall-missing-group" data-step={group.step}>
          <p className="wall-missing-step">{group.stepLabel}</p>
          <ul className="wall-missing-list">
            {group.items.map((field) => (
              <li key={field.path}>
                <Sub text={field.label} /> <code>{field.path}</code>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
