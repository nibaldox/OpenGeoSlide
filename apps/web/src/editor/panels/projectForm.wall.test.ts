// MB-E33.10.e (R-P-07): con el muro del puente en el modelo, «Solo cambiar la etiqueta» de unidades se rechaza (cambiaría la resistencia del muro
// sin convertirla) y el diálogo de unidades lo explica sin romper el resto: «Convertir los valores» sigue siendo la opción recomendada y con el foco.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UnitsDialog } from './ProjectPanel';
import { currentUnits, unitsChangeDialog, unitsChoiceCommand } from './projectForm';

const TEXT = 'El modelo tiene el muro del puente: para cambiar el sistema de unidades use «Convertir los valores».';
const SI = currentUnits({ units: 'SI' });
const IMPERIAL = currentUnits({ units: 'imperial' });

describe('unitsChangeDialog con el muro del puente (MB-E33.10.e)', () => {
  it('«Solo cambiar la etiqueta» queda deshabilitada y su descripción es el texto del contrato', () => {
    const d = unitsChangeDialog(SI, 'imperial', { wall: true });
    const label = d.options.find((o) => o.id === 'label')!;
    expect(label.disabled).toBe(true);
    expect(label.description).toBe(TEXT);
  });

  it('el resto del diálogo no cambia: «Convertir los valores» recomendada, con el foco, y «Cancelar» habilitados', () => {
    const d = unitsChangeDialog(SI, 'imperial', { wall: true });
    expect(d.options.map((o) => o.id)).toEqual(['convert', 'label', 'cancel']);
    expect(d.defaultOption).toBe('convert');
    const convert = d.options.find((o) => o.id === 'convert')!;
    expect(convert.recommended).toBe(true);
    expect(convert.disabled).toBeFalsy();
    expect(d.options.find((o) => o.id === 'cancel')!.disabled).toBeFalsy();
    expect(unitsChangeDialog(IMPERIAL, 'SI', { wall: true }).defaultOption).toBe('convert');
  });

  it('sin el muro, las opciones son las de siempre', () => {
    for (const wall of [undefined, false]) {
      const d = unitsChangeDialog(SI, 'imperial', { wall });
      expect(d.options.every((o) => !o.disabled)).toBe(true);
      expect(d.options.find((o) => o.id === 'label')!.description).toContain('no convierte los valores del modelo');
    }
  });

  it('con una etiqueta sin convención conocida y el muro, solo queda cancelar (el foco va a «Cancelar»)', () => {
    const d = unitsChangeDialog(currentUnits({ units: 'metrico' }), 'imperial', { wall: true });
    expect(d.options.map((o) => o.id)).toEqual(['label', 'cancel']);
    expect(d.options[0]!.disabled).toBe(true);
    expect(d.defaultOption).toBe('cancel');
  });

  it('el comando de la opción «convert» no cambia (lo decide el reductor y deja el muro protegido)', () => {
    expect(unitsChoiceCommand({ units: 'SI' } as never, 'imperial', 'convert')).toEqual({ type: 'units/convert', units: 'imperial' });
  });
});

describe('UnitsDialog (marcado) con el muro del puente', () => {
  const html = (wall: boolean): string => renderToStaticMarkup(createElement(UnitsDialog, { from: SI, to: 'imperial', wall, onChoose: () => undefined }));
  const button = (markup: string, choice: string): string => markup.split('<button').find((b) => b.includes(`data-units-choice="${choice}"`)) ?? '';

  it('el botón de la etiqueta va `disabled`, con el texto del contrato visible y enlazado; los otros no', () => {
    const m = html(true);
    expect(button(m, 'label')).toContain('disabled');
    expect(button(m, 'convert')).not.toContain('disabled');
    expect(button(m, 'cancel')).not.toContain('disabled');
    expect(m).toContain(TEXT);
    const describedBy = /aria-describedby="([^"]+)"/.exec(button(m, 'label'))?.[1];
    expect(describedBy).toBeTruthy();
    expect(m).toContain(`id="${describedBy}"`);
  });

  it('sin el muro, ningún botón va deshabilitado y no aparece el texto', () => {
    const m = html(false);
    for (const c of ['convert', 'label', 'cancel']) expect(button(m, c)).not.toContain('disabled');
    expect(m).not.toContain(TEXT);
  });
});

describe('unitsChangeDialog: muro y variables probabilísticas juntos (unión MB + M2)', () => {
  it('deshabilita «Solo cambiar la etiqueta» y nombra las variables probabilísticas en la conversión', () => {
    const d = unitsChangeDialog(SI, 'imperial', { wall: true, hasProbabilistic: true });
    expect(d.options.find((o) => o.id === 'label')?.disabled).toBe(true);
    expect(d.options.find((o) => o.id === 'convert')?.description).toContain('probabilísticas');
  });
  it('sin opciones no hay muro ni variables probabilísticas', () => {
    const d = unitsChangeDialog(SI, 'imperial');
    expect(d.options.find((o) => o.id === 'label')?.disabled).not.toBe(true);
    expect(d.options.find((o) => o.id === 'convert')?.description).not.toContain('probabilísticas');
  });
});
