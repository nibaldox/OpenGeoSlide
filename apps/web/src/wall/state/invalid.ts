// Incidencias que solo dicen «falta un dato» (MB-E26.4). Puro.
//
// `validateDocument` espeja al motor, y el motor rechaza un documento al que le falta algo con el mismo tono que uno con un
// valor malo: «indique exactamente uno de wall_friction_ratio y wall_friction» (form02.ts, `frictionPairAt`), «indique una
// o dos teorías distintas» (form02.ts, `retainingAt`), «es obligatorio con type "strand"» (form.ts) y «es obligatorio con agua» (form02.ts). Para el formulario esas
// incidencias de ausencia no son errores: la ausencia la cuentan «Faltan N datos» y el estado de faltante del paso (MB-E23).
// Si se dejaran pasar, un documento nuevo, o un muro creado desde un talud, tendría pasos en rojo («!») sin ningún valor
// inválido. El rojo es solo para un valor inválido.

import { getAt, type Doc, type Issue } from '../form';

const PAIR = /^indique exactamente uno de (\w+) y (\w+)$/;

/** ¿La incidencia solo dice que falta el dato? Una de ausencia desaparece al rellenar el campo; una de valor, no. */
export function isMissingIssue(doc: Doc, issue: Issue): boolean {
  // Un par de roce sin razón ni ángulo; con los dos a la vez es un valor inválido.
  const pair = issue.path === 'interface' ? PAIR.exec(issue.message) : null;
  if (pair !== null) return getAt(doc, `interface.${pair[1]}`) === undefined && getAt(doc, `interface.${pair[2]}`) === undefined;
  // Una lista de teorías vacía: todavía no se eligió ninguna.
  if (issue.path === 'stability.theories') {
    const list = getAt(doc, 'stability.theories');
    return Array.isArray(list) && list.length === 0;
  }
  // Un dato que el motor exige en este caso y no está: la carga de rotura del torón, γ_sat con agua.
  if (issue.path === 'anchors.tendon.strand_smts' || issue.path === 'ground.soil.unit_weight_sat') {
    return issue.message.startsWith('es obligatorio') && getAt(doc, issue.path) === undefined;
  }
  return false;
}

/** Las incidencias de `validateDocument` sin las que solo dicen que falta un dato. */
export function withoutMissingIssues(doc: Doc, issues: readonly Issue[]): Issue[] {
  return issues.filter((issue) => !isMissingIssue(doc, issue));
}
