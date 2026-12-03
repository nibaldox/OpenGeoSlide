// MB-E33.10.e y MB-E33.11.b (R-P-07, R-Q-02, R-Q-03): el diálogo de unidades decide «Solo cambiar la etiqueta» con el invariante de la protección
// (`unitsLabelRefusal`, que usa `protectionBreach`) y, si la deshabilita, su descripción dice qué hacer: tres casos (sistema conocido, sistema sin
// convención, material del muro sin región). «Convertir los valores» sigue siendo la opción recomendada y con el foco.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ModelDoc } from '../types';
import { unitsLabelRefusal } from '../state/protection';
import { UnitsDialog } from './ProjectPanel';
import { currentUnits, unitsChangeDialog, unitsChoiceCommand, unitsDialogFor } from './projectForm';

const T_CONVERT = 'Cambiaría la resistencia del muro del puente sin convertirla: use «Convertir los valores».';
const T_SI_FIRST = 'Cambie primero la etiqueta a «SI» (el muro ya cuenta en SI) y después use «Convertir los valores».';
const T_UNUSED = 'El material «Pantalla Q» del muro sigue en la lista aunque ninguna región lo usa: quítelo en Materiales para cambiar solo la etiqueta, o use «Convertir los valores».';
const T_OLD = 'El modelo tiene el muro del puente';

const load = (name: string): ModelDoc => JSON.parse(readFileSync(new URL(`../../../../../docs/mb/e2e/fixtures/${name}.ogs.json`, import.meta.url), 'utf8')) as ModelDoc;
/** El corte del revisor con un solo muro (`hormigon-q`, 5000/45 por propiedades) en la región 3; sistema SI. */
const known = (): ModelDoc => {
  const d = load('dos-muros');
  return { ...d, materials: d.materials.filter((m) => m.id !== 'segundo-q'), regions: d.regions.filter((r) => r.material !== 'segundo-q') };
};
const other = (): ModelDoc => load('unidades-otras'); // units: "kPa", el mismo muro
const unused = (): ModelDoc => ({ ...known(), regions: known().regions.filter((r) => r.material !== 'hormigon-q') }); // el muro sigue en la lista sin región
const noWall = (): ModelDoc => ({ ...known(), materials: known().materials.filter((m) => m.id !== 'hormigon-q'), regions: known().regions.filter((r) => r.material !== 'hormigon-q') });

const label = (d: ReturnType<typeof unitsDialogFor>) => d.options.find((o) => o.id === 'label')!;

describe('unitsDialogFor · los tres casos de MB-E33.11.b', () => {
  it('sistema conocido con el muro en una región: «Solo cambiar la etiqueta» deshabilitada con el texto de convertir', () => {
    const d = unitsDialogFor(known(), 'imperial');
    expect(label(d).disabled).toBe(true);
    expect(label(d).description).toBe(T_CONVERT);
    expect(d.options.map((o) => o.id)).toEqual(['convert', 'label', 'cancel']);
    expect(d.defaultOption).toBe('convert');
    expect(d.options.find((o) => o.id === 'convert')!.recommended).toBe(true);
    expect(d.options.find((o) => o.id === 'convert')!.disabled).toBeFalsy();
    expect(d.options.find((o) => o.id === 'cancel')!.disabled).toBeFalsy();
  });

  it('sistema desconocido («kPa»): «SI» se ofrece y no cambia el muro; la imperial se deshabilita con el texto de cambiar primero a SI', () => {
    const doc = other();
    const si = unitsDialogFor(doc, 'SI');
    expect(label(si).disabled).toBeFalsy();
    expect(si.defaultOption).toBe('label');
    expect(si.options.map((o) => o.id)).toEqual(['label', 'cancel']);
    const cmd = unitsChoiceCommand(doc, 'SI', 'label');
    expect(cmd).toEqual({ type: 'units/set', units: 'SI' });
    const imp = unitsDialogFor(doc, 'imperial');
    expect(label(imp).disabled).toBe(true);
    expect(label(imp).description).toBe(T_SI_FIRST);
    expect(imp.defaultOption).toBe('cancel');
  });

  it('el material del muro sin región: el texto lo nombra y nunca dice «El modelo tiene el muro del puente»', () => {
    const d = unitsDialogFor(unused(), 'imperial');
    expect(label(d).disabled).toBe(true);
    expect(label(d).description).toBe(T_UNUSED);
    expect(JSON.stringify(d)).not.toContain(T_OLD);
  });

  it('MB-E33.11.d: el muro del puente (id y nombre) también deshabilita la etiqueta a imperial', () => {
    const d = known();
    const puente = { ...d, materials: d.materials.map((m) => (m.id === 'hormigon-q' ? { ...m, id: 'muro-rigido', name: 'Muro (región rígida)' } : m)), regions: d.regions.map((r) => (r.material === 'hormigon-q' ? { ...r, material: 'muro-rigido' } : r)) };
    const x = unitsDialogFor(puente, 'imperial');
    expect(label(x).disabled).toBe(true);
    expect(label(x).description).toBe(T_CONVERT);
  });

  it('sin muro todo queda habilitado, con la advertencia de siempre en la etiqueta', () => {
    for (const to of ['imperial'] as const) {
      const d = unitsDialogFor(noWall(), to);
      expect(d.options.every((o) => !o.disabled)).toBe(true);
      expect(label(d).description).toContain('no convierte los valores del modelo');
    }
  });

  it('ninguno de los tres casos usa el texto anterior de 10.e', () => {
    for (const doc of [known(), other(), unused()]) expect(JSON.stringify(unitsDialogFor(doc, 'imperial'))).not.toContain(T_OLD);
  });

  it('el comando de la opción «convert» no cambia (lo decide el reductor y deja el muro protegido)', () => {
    expect(unitsChoiceCommand({ units: 'SI' } as never, 'imperial', 'convert')).toEqual({ type: 'units/convert', units: 'imperial' });
  });

  it('el diálogo y el reductor leen la misma función', () => {
    expect(label(unitsDialogFor(known(), 'imperial')).description).toBe(unitsLabelRefusal(known(), 'imperial'));
  });
});

describe('unitsChangeDialog con un sistema sin convención y «Solo cambiar la etiqueta» deshabilitada', () => {
  it('solo queda cancelar y el foco va a «Cancelar»', () => {
    const d = unitsChangeDialog(currentUnits({ units: 'metrico' }), 'imperial', { labelRefusal: T_SI_FIRST });
    expect(d.options.map((o) => o.id)).toEqual(['label', 'cancel']);
    expect(d.options[0]!.disabled).toBe(true);
    expect(d.defaultOption).toBe('cancel');
  });
});

describe('UnitsDialog (marcado) en los tres casos', () => {
  const html = (doc: ModelDoc, to: 'SI' | 'imperial'): string =>
    renderToStaticMarkup(createElement(UnitsDialog, { from: currentUnits(doc), to, labelRefusal: unitsLabelRefusal(doc, to), onChoose: () => undefined }));
  const button = (markup: string, choice: string): string => markup.split('<button').find((b) => b.includes(`data-units-choice="${choice}"`)) ?? '';

  it('sistema conocido: el botón de la etiqueta va `disabled`, con su texto visible y enlazado; los otros no', () => {
    const m = html(known(), 'imperial');
    expect(button(m, 'label')).toContain('disabled');
    expect(button(m, 'convert')).not.toContain('disabled');
    expect(button(m, 'cancel')).not.toContain('disabled');
    expect(m).toContain(T_CONVERT);
    const describedBy = /aria-describedby="([^"]+)"/.exec(button(m, 'label'))?.[1];
    expect(describedBy).toBeTruthy();
    expect(m).toContain(`id="${describedBy}"`);
  });

  it('sistema desconocido: a «SI» la etiqueta va habilitada; a imperial, deshabilitada con su texto', () => {
    expect(button(html(other(), 'SI'), 'label')).not.toContain('disabled');
    const m = html(other(), 'imperial');
    expect(button(m, 'label')).toContain('disabled');
    expect(m).toContain(T_SI_FIRST);
  });

  it('el material del muro sin región: texto propio y no el anterior', () => {
    const m = html(unused(), 'imperial');
    expect(m).toContain(T_UNUSED);
    expect(m).not.toContain(T_OLD);
  });

  it('sin muro, ningún botón va deshabilitado', () => {
    const m = html(noWall(), 'imperial');
    for (const c of ['convert', 'label', 'cancel']) expect(button(m, c)).not.toContain('disabled');
  });
});

describe('unitsDialogFor: muro y variables probabilísticas juntos (unión MB + M2)', () => {
  const withProb = (d: ModelDoc): ModelDoc =>
    ({ ...d, analysis: { ...d.analysis, probabilistic: { ...(d.analysis?.probabilistic ?? {}), variables: [{ target: 'x' }] } } }) as unknown as ModelDoc;

  it('con el muro deshabilita «Solo cambiar la etiqueta» con el texto de 11.b y la conversión nombra las variables probabilísticas', () => {
    const d = unitsDialogFor(withProb(known()), 'imperial');
    expect(label(d).disabled).toBe(true);
    expect(label(d).description).toBe(T_CONVERT);
    expect(d.options.find((o) => o.id === 'convert')?.description).toContain('probabilísticas');
  });

  it('sin muro ni variables, la etiqueta se ofrece y la conversión no las nombra', () => {
    const d = unitsDialogFor(noWall(), 'imperial');
    expect(label(d).disabled).toBeFalsy();
    expect(d.options.find((o) => o.id === 'convert')?.description).not.toContain('probabilísticas');
  });

  it('el componente pasa las dos opciones al diálogo', () => {
    const m = renderToStaticMarkup(
      createElement(UnitsDialog, { from: currentUnits({ units: 'SI' }), to: 'imperial', labelRefusal: T_CONVERT, hasProbabilistic: true, onChoose: () => {} }),
    );
    expect(m).toContain(T_CONVERT);
    expect(m).toContain('probabilísticas');
  });
});
