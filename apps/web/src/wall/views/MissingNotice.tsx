// Aviso de «Calcular» con datos obligatorios que faltan (MB-E23, punto 3): va en el área de mensajes del Lienzo, donde
// antes iba el error del motor. Lista los rótulos del formulario agrupados por paso y, dentro del paso, por la subsección del formulario (solo el rótulo; la ruta JSON va en
// `title` del ítem) y lleva a «Ir al primer dato que falta». Su texto de estado es la región viva: se anuncia al aparecer.
// Solo pinta.

import { Sub } from '../labels';
import type { MissingField } from '../state/steps';
import './missing.css';

/** Los campos de un paso que caen en una misma subsección del formulario (`title` nulo: sin subsección titulada). */
interface SectionGroup {
  title: string | null;
  items: MissingField[];
}

interface StepGroup {
  step: string;
  stepLabel: string;
  items: MissingField[];
  /** Los mismos campos, agrupados por la subsección del formulario donde están (en el orden del formulario). */
  sections: SectionGroup[];
}

/** Los campos agrupados por paso, en el orden en que aparecen (un paso, un grupo). */
export function groupByStep(missing: readonly MissingField[]): StepGroup[] {
  const groups: StepGroup[] = [];
  for (const field of missing) {
    const last = groups[groups.length - 1];
    if (last && last.step === field.step) last.items.push(field);
    else groups.push({ step: field.step, stepLabel: field.stepLabel, items: [field], sections: [] });
  }
  // Dentro de un paso, los campos seguidos de una misma subsección van juntos: «Peso unitario γ» del relleno y el de la
  // cimentación no se mezclan en una lista.
  for (const group of groups) {
    for (const field of group.items) {
      const title = field.section ?? null;
      const last = group.sections[group.sections.length - 1];
      if (last && last.title === title) last.items.push(field);
      else group.sections.push({ title, items: [field] });
    }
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
            {group.sections.map((section, index) => (
              <div key={index} className="wall-missing-section" data-section={section.title ?? undefined}>
                {section.title !== null ? <p className="wall-missing-sub">{section.title}</p> : null}
                <ul className="wall-missing-list">
                  {section.items.map((field) => (
                    <li key={field.path} title={field.path}>
                      <Sub text={field.label} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
