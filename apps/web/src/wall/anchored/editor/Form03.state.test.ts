// MB3-E-T1 paso 4 · el formulario con estado (renderizador sin DOM: `harness03.ts`): agregar, quitar y mover estratos y filas con BORRADORES ABIERTOS (E9 E-4), «usar el común | propio»,
// y los cambios que reescriben varias rutas (construcción, método de fondo, by_stratum). Las pruebas escriben en los campos y pulsan los botones del formulario real.

import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { setAt } from '../../form';

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), ...(await import('./harness03')).hookOverrides }));

const { mount } = await import('./harness03');
const { editor } = await import('./index');
const { withDraft } = await import('../../drafts');
const { fieldId } = await import('../../formFields');
const { edited } = await import('./validate03.cases');
const { listOf03 } = await import('./lists03');
type Doc = import('../../form').Doc;
type DraftMap = import('../../drafts').DraftMap;
type HostNode = import('./harness03').HostNode;

/** La página: el documento, los borradores por ruta (como `WallApp`), y el formulario de un paso montado. */
function page(step: string, start: Doc) {
  let doc = start;
  let drafts: DraftMap = {};
  const replaced: { doc: Doc; key?: string }[] = [];
  const onDraft = (key: string, label: string, text: string | null): void => {
    drafts = withDraft(drafts, key, label, text);
  };
  const props = () => ({
    ctx: { doc, issues: [], onSet: (path: string, value: unknown) => set(path, value), onDraft },
    onReplace: (next: Doc, key?: string) => {
      doc = next;
      replaced.push({ doc: next, key });
      m.setRoot(make);
    },
    step,
  });
  const make = () => createElement(editor.Form, props());
  // `setField` de WallApp: `setAt` y repinta.
  const set = (path: string, value: unknown): void => {
    doc = setAt(doc, path, value);
    m.setRoot(make);
  };
  const m = mount(make);
  return {
    m,
    get doc() {
      return doc;
    },
    drafts: () => Object.keys(drafts).sort(),
    draftText: (key: string) => drafts[key]?.text,
    replaced,
    input: (path: string): HostNode => {
      const n = m.find((x) => (x.type === 'input' || x.type === 'select') && x.props.id === fieldId(path));
      if (!n) throw new Error(`sin campo ${path}`);
      return n;
    },
    type: (path: string, text: string): void => m.act(() => page_input(m, path).props.onChange({ target: { value: text } })),
    click: (label: string): void => m.act(() => m.byLabel(label).props.onClick()),
    clickText: (text: string): void => m.act(() => m.byText('button', text).props.onClick()),
    has: (path: string): boolean => m.find((x) => (x.type === 'input' || x.type === 'select') && x.props.id === fieldId(path)) !== undefined,
    disabled: (label: string): boolean => m.byLabel(label).props.disabled === true,
  };
}
function page_input(m: ReturnType<typeof mount>, path: string): HostNode {
  const n = m.find((x) => (x.type === 'input' || x.type === 'select') && x.props.id === fieldId(path));
  if (!n) throw new Error(`sin campo ${path}`);
  return n;
}

const three = (): Doc => edited(['ground.strata', [
  { name: 'a', top_depth: 0, unit_weight: 18, unit_weight_sat: 20, friction_angle: 30, undrained_strength: 40 },
  { name: 'b', top_depth: 4, unit_weight: 19, unit_weight_sat: 21, friction_angle: 34, undrained_strength: 40 },
  { name: 'c', top_depth: 7, unit_weight: 20, unit_weight_sat: 22, friction_angle: 36, undrained_strength: 40 },
]]);
const strataNames = (doc: Doc): unknown[] => listOf03(doc, 'ground.strata').map((s) => (s as { name: string }).name);
const strataTops = (doc: Doc): unknown[] => listOf03(doc, 'ground.strata').map((s) => (s as { top_depth: number }).top_depth);

describe('listas con borradores abiertos: los borradores siguen a su elemento', () => {
  it('un campo con texto que no es número anuncia su borrador con su ruta', () => {
    const p = page('suelo', three());
    p.type('ground.strata[0].unit_weight', 'abc');
    p.type('ground.strata[2].friction_angle', '3,x');
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight', 'ground.strata[2].friction_angle']);
  });

  it('quitar el estrato 2: los borradores de los demás se re-indexan y conservan su texto', () => {
    const p = page('suelo', three());
    p.type('ground.strata[0].unit_weight', 'abc');
    p.type('ground.strata[2].friction_angle', '3,x');
    p.type('ground.strata[1].unit_weight', '1,x');
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight', 'ground.strata[1].unit_weight', 'ground.strata[2].friction_angle']);
    p.click('Quitar el estrato 2');
    expect(strataNames(p.doc)).toEqual(['a', 'c']);
    // El borrador del estrato quitado se fue; el del tercero pasó a la ruta del segundo con su texto.
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight', 'ground.strata[1].friction_angle']);
    expect(p.draftText('ground.strata[1].friction_angle')).toBe('3,x');
    expect(p.input('ground.strata[1].friction_angle').props.value).toBe('3,x');
    expect(p.input('ground.strata[0].unit_weight').props.value).toBe('abc');
  });

  it('quitar el primer estrato: el siguiente empieza en 0 y sus borradores pasan a la ruta 0', () => {
    const p = page('suelo', three());
    p.type('ground.strata[1].unit_weight', 'zz');
    p.type('ground.strata[0].friction_angle', 'qq');
    p.click('Quitar el estrato 1');
    expect(strataNames(p.doc)).toEqual(['b', 'c']);
    expect(strataTops(p.doc)).toEqual([0, 7]);
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight']);
    expect(p.draftText('ground.strata[0].unit_weight')).toBe('zz');
  });

  it('mover un estrato con borradores: cada borrador sigue al estrato, y la profundidad se queda en su lugar', () => {
    const p = page('suelo', three());
    p.type('ground.strata[0].unit_weight', 'abc');
    p.type('ground.strata[1].friction_angle', 'ñ');
    p.click('Bajar el estrato 1');
    expect(strataNames(p.doc)).toEqual(['b', 'a', 'c']);
    expect(strataTops(p.doc)).toEqual([0, 4, 7]);
    expect(p.drafts()).toEqual(['ground.strata[0].friction_angle', 'ground.strata[1].unit_weight']);
    expect(p.draftText('ground.strata[1].unit_weight')).toBe('abc');
    expect(p.draftText('ground.strata[0].friction_angle')).toBe('ñ');
    // Y de vuelta.
    p.click('Subir el estrato 2');
    expect(strataNames(p.doc)).toEqual(['a', 'b', 'c']);
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight', 'ground.strata[1].friction_angle']);
  });

  it('mover dos veces seguidas no deja borradores huérfanos ni repetidos', () => {
    const p = page('suelo', three());
    p.type('ground.strata[0].unit_weight', 'abc');
    p.click('Bajar el estrato 1');
    p.click('Bajar el estrato 2');
    expect(strataNames(p.doc)).toEqual(['b', 'c', 'a']);
    expect(p.drafts()).toEqual(['ground.strata[2].unit_weight']);
    p.click('Subir el estrato 3');
    p.click('Subir el estrato 2');
    expect(p.drafts()).toEqual(['ground.strata[0].unit_weight']);
  });

  it('quitar un estrato con un borrador abierto retira ese borrador (ya no bloquea calcular)', () => {
    const p = page('suelo', three());
    p.type('ground.strata[1].unit_weight', 'abc');
    expect(p.drafts()).toEqual(['ground.strata[1].unit_weight']);
    p.click('Quitar el estrato 2');
    expect(p.drafts()).toEqual([]);
  });

  it('agregar un estrato no mueve los borradores; el estrato nuevo está vacío', () => {
    const p = page('suelo', three());
    p.type('ground.strata[1].unit_weight', 'abc');
    p.clickText('Agregar un estrato');
    expect(listOf03(p.doc, 'ground.strata')).toHaveLength(4);
    expect(listOf03(p.doc, 'ground.strata')[3]).toEqual({});
    expect(p.drafts()).toEqual(['ground.strata[1].unit_weight']);
  });

  it('con un solo estrato no se puede quitar; con uno solo no se sube ni se baja', () => {
    const p = page('suelo', edited(['ground.strata', [{ name: 'x', top_depth: 0 }]]));
    expect(p.disabled('Quitar el estrato 1')).toBe(true);
    expect(p.disabled('Subir el estrato 1')).toBe(true);
    expect(p.disabled('Bajar el estrato 1')).toBe(true);
  });

  it('lo mismo con las filas de anclajes', () => {
    const p = page('anclajes', edited());
    p.type('anchors.rows[0].depth', 'p1');
    p.type('anchors.rows[2].depth', 'p3');
    p.click('Quitar la fila 2');
    expect(listOf03(p.doc, 'anchors.rows')).toHaveLength(2);
    expect(p.drafts()).toEqual(['anchors.rows[0].depth', 'anchors.rows[1].depth']);
    expect(p.draftText('anchors.rows[1].depth')).toBe('p3');
    p.click('Subir la fila 2');
    // La profundidad queda en su lugar: el valor del documento no cambia, y el borrador de ese campo (que no se movió con la fila) se reemplaza por el valor.
    expect((listOf03(p.doc, 'anchors.rows')[0] as { depth: number }).depth).toBe(2);
    expect((listOf03(p.doc, 'anchors.rows')[1] as { depth: number }).depth).toBe(8);
  });

  it('los ajustes propios de la fila se mueven con la fila y las profundidades se quedan', () => {
    const p = page('anclajes', edited());
    p.click('Subir la fila 2');
    const rows = listOf03(p.doc, 'anchors.rows') as { depth: number; inclination?: number }[];
    expect(rows.map((r) => r.depth)).toEqual([2, 5, 8]);
    expect(rows.map((r) => r.inclination)).toEqual([20, undefined, undefined]);
  });
});

describe('usar el común o propio', () => {
  it('θ de la fila 1: «Propio» escribe el común y deja el campo editable; «Usar el común» lo quita', () => {
    const p = page('anclajes', edited());
    expect(p.input('anchors.rows[0].inclination').props.type).toBe('radio'); // «Usar el común» lleva el id del campo oculto (U-07); no hay campo numérico
    const fieldsets = p.m.nodes.filter((n) => n.type === 'fieldset');
    const theta = fieldsets.find((f) => JSON.stringify(f.children).includes('Inclinación θ') && JSON.stringify(f.children).includes('Usar el común (15°)'));
    expect(theta).toBeDefined();
    const radiosOf = (f: HostNode): HostNode[] => {
      const out: HostNode[] = [];
      const walk = (n: HostNode | string): void => {
        if (typeof n === 'string') return;
        if (n.type === 'input' && n.props.type === 'radio') out.push(n);
        n.children.forEach(walk);
      };
      walk(f);
      return out;
    };
    const [, mine] = radiosOf(theta as HostNode);
    p.m.act(() => (mine as HostNode).props.onChange({ target: { checked: true } }));
    expect((listOf03(p.doc, 'anchors.rows')[0] as { inclination?: number }).inclination).toBe(15);
    expect(p.has('anchors.rows[0].inclination')).toBe(true);
  });
});

describe('los campos condicionales cambian las rutas que dependen', () => {
  it('pasar a muro pantalla quita la separación de perfiles y el catálogo, y su campo desaparece', () => {
    const p = page('muro', edited(['structure.catalog', [{ id: 'A' }]]));
    expect(p.has('wall.profile_spacing')).toBe(true);
    p.m.act(() => p.input('wall.construction').props.onChange({ target: { value: 'diaphragm' } }));
    expect(p.doc).toMatchObject({ wall: { construction: 'diaphragm' } });
    expect((p.doc.wall as Record<string, unknown>).profile_spacing).toBeUndefined();
    expect((p.doc.structure as Record<string, unknown>).catalog).toBeUndefined();
    expect(p.has('wall.profile_spacing')).toBe(false);
  });

  it('el empotramiento «dado» agrega su largo y «sin dato» lo quita', () => {
    const p = page('muro', edited());
    p.m.act(() => p.input('wall.embedment.method').props.onChange({ target: { value: 'none' } }));
    expect((p.doc.wall as { embedment: unknown }).embedment).toEqual({ method: 'none' });
    expect(p.has('wall.embedment.depth')).toBe(false);
    p.m.act(() => p.input('wall.embedment.method').props.onChange({ target: { value: 'given' } }));
    expect((p.doc.wall as { embedment: unknown }).embedment).toEqual({ method: 'given' });
    expect(p.has('wall.embedment.depth')).toBe(true);
  });

  it('la adherencia por estrato quita el q_u común y agrega las columnas del suelo', () => {
    const p = page('anclajes', edited());
    expect(p.has('anchors.bond.ultimate_transfer-mode')).toBe(true);
    p.m.act(() => p.input('anchors.bond.by_stratum').props.onChange({ target: { checked: true } }));
    expect((p.doc.anchors as { bond: Record<string, unknown> }).bond.by_stratum).toBe(true);
    expect((p.doc.anchors as { bond: Record<string, unknown> }).bond.ultimate_transfer).toBeUndefined();
    expect(p.has('anchors.bond.ultimate_transfer-mode')).toBe(false);
    p.m.act(() => p.input('anchors.bond.by_stratum').props.onChange({ target: { checked: false } }));
    expect((p.doc.anchors as { bond: Record<string, unknown> }).bond.by_stratum).toBeUndefined();
  });

  it('cambiar el método del fondo quita L o Nc, según el que no corresponde', () => {
    const p = page('fondo', edited());
    p.m.act(() => p.input('basal.method').props.onChange({ target: { value: 'terzaghi' } }));
    expect((p.doc.basal as Record<string, unknown>).length).toBeUndefined();
    p.type('basal.nc', '7');
    p.m.act(() => p.input('basal.method').props.onChange({ target: { value: 'das_chang' } }));
    expect((p.doc.basal as Record<string, unknown>).nc).toBeUndefined();
  });

  it('agregar y quitar la sección y el fondo, que son opcionales', () => {
    const s = page('seccion', edited(['structure', undefined]));
    s.clickText('Agregar la sección');
    expect(s.doc.structure).toEqual({});
    s.clickText('Quitar la sección');
    expect(s.doc.structure).toBeUndefined();
    const f = page('fondo', edited(['basal', undefined]));
    f.clickText('Agregar la revisión de fondo');
    expect(f.doc.basal).toEqual({});
    f.clickText('Quitar la revisión de fondo');
    expect(f.doc.basal).toBeUndefined();
  });

  it('el catálogo de la sección: «propio» empieza con un perfil vacío y «integrado» escribe builtin_w_shapes; la casilla del bulbo escribe true o false', () => {
    const s = page('seccion', edited());
    s.m.act(() => s.input('structure.catalog').props.onChange({ target: { value: 'custom' } }));
    expect((s.doc.structure as Record<string, unknown>).catalog).toEqual([{}]);
    s.m.act(() => s.input('structure.catalog').props.onChange({ target: { value: 'builtin' } }));
    expect((s.doc.structure as Record<string, unknown>).catalog).toBe('builtin_w_shapes');
    const g = page('suelo', edited(['anchors.bond.by_stratum', true], ['anchors.bond.ultimate_transfer', undefined], ['ground.strata[0].bond_ultimate_transfer', 90]));
    g.m.act(() => g.input('ground.strata[0].bond_allowed').props.onChange({ target: { checked: false } }));
    expect(listOf03(g.doc, 'ground.strata')[0]).toMatchObject({ bond_allowed: false });
    g.m.act(() => g.input('ground.strata[0].bond_allowed').props.onChange({ target: { checked: true } }));
    expect(listOf03(g.doc, 'ground.strata')[0]).toMatchObject({ bond_allowed: true });
  });

  it('K de la sobrecarga: «un número» deja el campo numérico, «ka» lo escribe', () => {
    const p = page('agua', edited());
    p.m.act(() => p.input('ground.surcharge.coefficient').props.onChange({ target: { value: 'number' } }));
    expect((p.doc.ground as { surcharge: Record<string, unknown> }).surcharge.coefficient).toBeUndefined();
    p.type('ground.surcharge.coefficient', '0,5');
    expect((p.doc.ground as { surcharge: Record<string, unknown> }).surcharge.coefficient).toBe(0.5);
  });
});
