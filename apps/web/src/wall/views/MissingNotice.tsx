// Aviso de «Calcular» con datos obligatorios que faltan (MB-E23, punto 3): va en el área de mensajes del Lienzo, donde
// antes iba el error del motor. Lista los rótulos del formulario agrupados por paso (solo el rótulo; la ruta JSON va en
// `title` del ítem) y lleva a «Ir al primer dato que falta». Su texto de estado es la región viva: se anuncia al aparecer.
// Solo pinta.

import { Sub } from '../labels';
import type { MissingField } from '../state/steps';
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
  return (
    <div className="wall-missing" data-testid="wall-missing">
      <p className="wall-missing-title" role="status">
        {missingHeadingText(missing.length)}
      </p>
      <button type="button" className="gs-btn wall-missing-go" onClick={onGoToFirst}>
        Ir al primer dato que falta
      </button>
      <div className="wall-missing-groups">
        {groups.map((group) => (
          <div key={group.step} className="wall-missing-group" data-step={group.step}>
            <p className="wall-missing-step">{group.stepLabel}</p>
            <ul className="wall-missing-list">
              {group.items.map((field) => (
                <li key={field.path} title={field.path}>
                  <Sub text={field.label} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
