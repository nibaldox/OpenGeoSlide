// Diálogo «Revisar la estabilidad global» de la 0.3 (MB3-E9 E-6), con estado de verdad (`hookHarness`, sin DOM) y workers falsos: las opciones, el cliente propio
// que se crea al abrir y se libera al cerrar, el progreso con role="status", «Cancelar» (detiene el cálculo y deja abierto el diálogo), el resultado
// (ok, already_met, unreachable) con «Abrir el talud», y los errores con «Ir al campo». El motor real va en `wallToSlope03.dialog.engine.test.ts`.

import { createElement, type ReactElement } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostNode, Mounted } from '../editor/panels/hookHarness';
import { changeEvent } from '../editor/panels/hookHarness';
import type { AnchoredDialogProps } from '../wall/anchored/module';
import type { AnchoredReport } from '../wall/anchored/types03';
import { answer, engine, expectEditorUntouched, tick } from './wallToSlope03.dialog.testutil';
import WallToSlopeDialog03 from './WallToSlopeDialog03';

vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), ...(await import('../editor/panels/hookHarness')).hookOverrides }));
const { mount } = await import('../editor/panels/hookHarness');

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FHWA = read('../../../../crates/ogs-wall/tests/data/mb3a_fhwa_ejemplo_1.ogw.json');
const TRES = read('../wall/anchored/fixtures/tres_filas_napa_basal.ogw.json');
const REPORT_FHWA = JSON.parse(read('../wall/anchored/fixtures/fhwa_ejemplo_1.report.json')) as AnchoredReport;
const REPORT_TRES = JSON.parse(read('../wall/anchored/fixtures/tres_filas_napa_basal.report.json')) as AnchoredReport;

type Props = Partial<AnchoredDialogProps> & { text?: string; report?: AnchoredReport };

function open(props: Props = {}, reply?: Parameters<typeof engine>[0]) {
  const e = engine(reply);
  const calls = { cancel: 0, open: [] as { text: string; fileName: string }[], goto: [] as string[] };
  const create = vi.fn(e.createClient);
  const text = props.text ?? FHWA;
  const report = props.report ?? (text === TRES ? REPORT_TRES : REPORT_FHWA);
  const m = mount(
    () =>
      createElement(WallToSlopeDialog03 as unknown as (p: Record<string, unknown>) => ReactElement, {
        text,
        report,
        onCancel: () => (calls.cancel += 1),
        onOpenSlope: async (o: { text: string; fileName: string }) => {
          calls.open.push(o);
          return true;
        },
        onGoToField: (path: string) => calls.goto.push(path),
        createClient: create,
        ...props,
      }),
  );
  return { ...e, m, calls, create };
}

const byId = (m: Mounted, id: string): HostNode => {
  const n = m.find((x) => x.props['data-testid'] === id);
  if (!n) throw new Error(`sin data-testid «${id}»`);
  return n;
};
const has = (m: Mounted, id: string): boolean => m.find((x) => x.props['data-testid'] === id) !== undefined;
const text = (n: HostNode | string): string => (typeof n === 'string' ? n : n.children.map(text).join(''));
const press = (m: Mounted, id: string): void => m.act(() => byId(m, id).props.onClick?.({ preventDefault() {} }) ?? byId(m, id).props.onSubmit?.({ preventDefault() {} }));
const submit = (m: Mounted): void => m.act(() => byId(m, 'bridge-dialog-03').props.onSubmit({ preventDefault() {} }));
const type = (m: Mounted, id: string, value: string): void => m.act(() => byId(m, id).props.onChange(changeEvent(value)));
const settle = async (m: Mounted, n = 40): Promise<void> => {
  for (let i = 0; i < n; i += 1) {
    await tick();
    m.act(() => {});
  }
};
const waitFor = async (m: Mounted, pred: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !pred(); i += 1) {
    await tick();
    m.act(() => {});
  }
  expect(pred()).toBe(true);
};
const status = (m: Mounted): string => text(byId(m, 'bridge03-status')).trim();

describe('WallToSlopeDialog03 · opciones', () => {
  it('FHWA 0.3: «calcular el requerido» con FS 1,3, empotramiento 0 y drenada; «dado» y «no drenada» deshabilitados con su razón', () => {
    const { m } = open();
    expect(byId(m, 'bridge03-embedment').props.value).toBe('0');
    expect(byId(m, 'bridge03-shear-required').props.checked).toBe(true);
    expect(byId(m, 'bridge03-shear-given').props.disabled).toBe(true);
    expect(byId(m, 'bridge03-fs-target').props.value).toBe('1,3');
    expect(byId(m, 'bridge03-strength-drained').props.checked).toBe(true);
    expect(byId(m, 'bridge03-strength-undrained').props.disabled).toBe(true);
    expect(m.text()).toContain('El documento no trae la capacidad de corte del muro');
    expect(m.text()).toContain('Ningún estrato tiene resistencia no drenada');
    expect(text(byId(m, 'bridge03-calculate'))).toBe('Calcular el cortante requerido');
  });

  it('3 filas: el empotramiento del documento (3), el cortante dado (150 kN/m) elegido y la resistencia no drenada disponible', () => {
    const { m } = open({ text: TRES });
    expect(byId(m, 'bridge03-embedment').props.value).toBe('3');
    expect(byId(m, 'bridge03-shear-given').props.checked).toBe(true);
    expect(byId(m, 'bridge03-shear-given').props.disabled).toBeFalsy();
    expect(m.text()).toContain('150 kN/m');
    expect(byId(m, 'bridge03-strength-undrained').props.disabled).toBeFalsy();
    expect(has(m, 'bridge03-fs-target')).toBe(false); // el FS objetivo solo con «requerido»
    expect(text(byId(m, 'bridge03-calculate'))).toBe('Preparar el talud');
    m.act(() => byId(m, 'bridge03-shear-required').props.onChange());
    expect(byId(m, 'bridge03-fs-target').props.value).toBe('1,3');
    expect(text(byId(m, 'bridge03-calculate'))).toBe('Calcular el cortante requerido');
  });

  it('cada campo tiene su label y cada aria-describedby apunta a un elemento que existe', () => {
    const { m } = open({ text: TRES });
    m.act(() => byId(m, 'bridge03-shear-required').props.onChange());
    type(m, 'bridge03-embedment', '-2');
    type(m, 'bridge03-fs-target', '0');
    submit(m);
    const ids = new Set(m.nodes.map((n) => n.props.id).filter(Boolean));
    const labelled = new Set(m.nodes.filter((n) => n.type === 'label').map((n) => n.props.htmlFor));
    for (const n of m.nodes.filter((x) => x.type === 'input')) {
      expect(labelled.has(n.props.id) || n.props['aria-label'] !== undefined, `input ${n.props['data-testid']} sin label`).toBe(true);
      for (const d of String(n.props['aria-describedby'] ?? '').split(' ').filter(Boolean)) expect(ids.has(d), `aria-describedby ${d}`).toBe(true);
    }
    expect(byId(m, 'bridge03-embedment').props['aria-invalid']).toBe(true);
    expect(byId(m, 'bridge03-fs-target').props['aria-invalid']).toBe(true);
  });

  it('un campo inválido no lanza el cálculo: muestra el error y el motor no recibe nada', async () => {
    const { m, workers } = open({ text: TRES });
    type(m, 'bridge03-embedment', 'abc');
    submit(m);
    expect(m.text()).toContain('El empotramiento debe ser un número mayor o igual que 0 m.');
    await settle(m, 3);
    expect(workers.flatMap((w) => w.sent)).toEqual([]);
    expect(has(m, 'bridge03-result')).toBe(false);
  });
});

describe('WallToSlopeDialog03 · motor propio', () => {
  it('crea su EngineClient al abrirse (una vez) y lo libera al cerrar: el worker se termina', () => {
    const { m, workers, create } = open();
    expect(create).toHaveBeenCalledTimes(1);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.port.terminated).toBe(false);
    m.unmount();
    expect(workers[0]!.port.terminated).toBe(true);
    expect(workers).toHaveLength(1);
  });

  it('con «dado» no usa el motor y ofrece abrir el talud con el cortante dado', async () => {
    const { m, workers, calls } = open({ text: TRES });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    expect(workers[0]!.sent).toEqual([]);
    expect(text(byId(m, 'bridge03-result'))).toContain('Cortante dado150 kN/m');
    press(m, 'bridge03-open');
    await settle(m, 3);
    expect(calls.open).toHaveLength(1);
    const slope = JSON.parse(calls.open[0]!.text) as { version: string; reinforcements: { force: number }[] };
    expect(slope.version).toBe('0.10');
    expect(slope.reinforcements[0]!.force).toBe(150);
    expect(calls.open[0]!.fileName).toBe('mb3e-seam-3-filas-napa-basal-estabilidad-global.ogs.json');
  });
});

describe('WallToSlopeDialog03 · cálculo del cortante requerido', () => {
  /** El motor retiene la respuesta de la petición `n` (global a todos los workers). */
  const holdAt = (n: number) => {
    let calls = 0;
    return (request: Parameters<typeof answer>[0]) => (++calls === n ? undefined : answer(request));
  };

  it('el progreso sale con role="status": «evaluación N · fase 1/2 · F = … kN/m · FS = …»; «Cancelar» detiene el cálculo y deja el diálogo abierto, sin tocar el worker del editor', async () => {
    const s = open({}, holdAt(4));
    const { m, workers, calls } = s;
    submit(m);
    await waitFor(m, () => workers[0]!.held.length === 1);
    m.act(() => {});
    const el = byId(m, 'bridge03-status');
    expect(el.props.role).toBe('status');
    expect(status(m)).toMatch(/^evaluación 3 · fase 1\/2 · F = \d+(,\d+)? kN\/m · FS = \d,\d\d$/);
    expect(text(byId(m, 'bridge03-cancel'))).toBe('Cancelar');
    expect(byId(m, 'bridge03-calculate').props.disabled).toBe(true);
    // el texto de espera (la medida en el navegador dio 11 a 16 s con FHWA y con 3 filas con napa: «unas decenas de segundos»)
    expect(text(byId(m, 'bridge03-wait'))).toBe('Puede tardar unas decenas de segundos: cada evaluación corre el motor de taludes en un proceso aparte.');
    press(m, 'bridge03-cancel');
    await waitFor(m, () => status(m) === 'Cálculo cancelado.');
    expect(calls.cancel).toBe(0); // el diálogo sigue abierto
    expect(workers[0]!.port.terminated).toBe(true); // SU worker, que se recreó
    expect(workers).toHaveLength(2);
    await expectEditorUntouched(s, expect);
    // el formulario sigue ahí y se puede calcular de nuevo
    expect(byId(m, 'bridge03-calculate').props.disabled).toBeFalsy();
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    expect(status(m)).toBe('Cálculo terminado.');
    expect(has(m, 'bridge03-wait')).toBe(false);
    // con el cálculo terminado, «Cancelar» cierra el diálogo
    press(m, 'bridge03-cancel');
    expect(calls.cancel).toBe(1);
  });

  it('cerrar con un cálculo en curso lo cancela y libera el worker (sin crear otro)', async () => {
    const s = open({}, holdAt(2));
    submit(s.m);
    await waitFor(s.m, () => s.workers[0]!.held.length === 1);
    s.m.unmount();
    await tick();
    expect(s.workers).toHaveLength(1);
    expect(s.workers[0]!.port.terminated).toBe(true);
    await expectEditorUntouched(s, expect);
  });

  it('ok: el cortante, el FS, las evaluaciones y el tiempo; las notas del puente; «Abrir el talud» llama a onOpenSlope con {text, fileName} y cierra el diálogo', async () => {
    const { m, calls } = open();
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    const result = text(byId(m, 'bridge03-result'));
    expect(result).toMatch(/Cortante requerido\d+(,\d+)? kN\/m/);
    expect(result).toMatch(/FS con ese cortante1,3\d/);
    expect(result).toMatch(/Evaluaciones\d+ \(fase 1: \d+ · fase 2: \d+\)/);
    expect(result).toMatch(/Tiempo\d+,\d s/);
    expect(has(m, 'bridge03-notes')).toBe(true);
    expect(text(byId(m, 'bridge03-notes'))).toContain('no es una capacidad dada del muro');
    expect(text(byId(m, 'bridge03-open'))).toBe('Abrir el talud');
    press(m, 'bridge03-open');
    await waitFor(m, () => calls.cancel === 1);
    expect(calls.open).toHaveLength(1);
    expect(calls.open[0]!.fileName).toBe('mb3a-fhwa-ejemplo-1-estabilidad-global.ogs.json');
    const slope = JSON.parse(calls.open[0]!.text) as { format: string; version: string; reinforcements: { force: number; type: string }[] };
    expect([slope.format, slope.version]).toEqual(['opengeoslide', '0.10']);
    expect(slope.reinforcements[0]!.force).toBeGreaterThan(119);
  });

  it('si onOpenSlope resuelve a false (no se confirmó descartar el muro), el diálogo sigue abierto', async () => {
    const { m, calls } = open({ onOpenSlope: async () => false });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    press(m, 'bridge03-open');
    await settle(m, 5);
    expect(calls.cancel).toBe(0);
    expect(has(m, 'bridge03-open')).toBe(true);
  });

  it('already_met: cortante 0 y se puede abrir', async () => {
    const { m } = open({}, (request) => {
      // FS 5 con cualquier cortante: el talud ya cumple sin el muro
      const out = answer(request) as { result: string };
      const parsed = JSON.parse(out.result) as { results: { fos: number }[] };
      parsed.results.forEach((r) => (r.fos = 5));
      return { ...out, result: JSON.stringify(parsed) };
    });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    expect(text(byId(m, 'bridge03-result'))).toContain('Cortante requerido0 kN/m');
    expect(text(byId(m, 'bridge03-notes'))).toContain('El talud ya cumple FS ≥ 1,3 sin el muro');
    expect(has(m, 'bridge03-open')).toBe(true);
  });

  it('unreachable: el FS máximo y las notas, sin «Abrir el talud»', async () => {
    const { m } = open({}, (request) => {
      const out = answer(request) as { result: string };
      const parsed = JSON.parse(out.result) as { results: { fos: number }[] };
      parsed.results.forEach((r) => (r.fos = 0.8));
      return { ...out, result: JSON.stringify(parsed) };
    });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'), );
    expect(text(byId(m, 'bridge03-result'))).toContain('FS máximo0,80');
    expect(text(byId(m, 'bridge03-notes'))).toContain('Ningún cortante basta');
    expect(has(m, 'bridge03-open')).toBe(false);
    expect(status(m)).toBe('Ningún cortante basta.');
  });

  it('cambiar una opción después de un resultado lo retira (el talud que se abre es el que se ve)', async () => {
    const { m } = open();
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    type(m, 'bridge03-fs-target', '1,5');
    expect(has(m, 'bridge03-result')).toBe(false);
    expect(has(m, 'bridge03-open')).toBe(false);
  });
});

describe('WallToSlopeDialog03 · errores', () => {
  it('un ModelError con ruta: su texto con role="alert" y «Ir al campo», que lleva al campo y no cierra por sí solo', async () => {
    const doc = JSON.parse(FHWA) as { ground: { strata: { top_depth: number }[] } };
    doc.ground.strata[0]!.top_depth = 2;
    const { m, calls } = open({ text: JSON.stringify(doc) });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-error'));
    const error = byId(m, 'bridge03-error');
    expect(error.props.role).toBe('alert');
    expect(text(error)).toContain('ground.strata[0].top_depth:');
    // MB3-E13 U-08: el texto del motor va literal y la ruta en <code> (el diálogo no pasa nada por `Sub`: ninguna etiqueta <sub>).
    const codes = (n: HostNode | string): string[] => (typeof n === 'string' ? [] : n.type === 'code' ? [text(n)] : n.children.flatMap(codes));
    expect(codes(error)).toContain('ground.strata[0].top_depth');
    expect(m.find((x) => x.type === 'sub')).toBeUndefined();
    press(m, 'bridge03-goto');
    expect(calls.goto).toEqual(['ground.strata[0].top_depth']);
  });

  it('un error con valores del motor entre comillas y palabras con «_»: literal, con los identificadores en <code> y sin subíndices', async () => {
    const message = 'wall.embedment.method: debe ser "none" o "given"; la fila usa by_stratum';
    const { m } = open({}, (request) => ({ id: request.id, ok: false, error: message }));
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-error'));
    const error = byId(m, 'bridge03-error');
    expect(text(error)).toContain(`ogs analyze: ${message}`);
    const codes = (n: HostNode | string): string[] => (typeof n === 'string' ? [] : n.type === 'code' ? [text(n)] : n.children.flatMap(codes));
    expect(codes(error)).toEqual(['wall.embedment.method', '"none"', '"given"', 'by_stratum']);
    expect(m.find((x) => x.type === 'sub')).toBeUndefined();
  });

  it('un fallo del motor: el BridgeError «ogs analyze: …» sin «Ir al campo»', async () => {
    const { m } = open({}, (request) => ({ id: request.id, ok: false, error: 'modelo inválido' }));
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-error'));
    expect(text(byId(m, 'bridge03-error'))).toContain('ogs analyze: modelo inválido');
    expect(has(m, 'bridge03-goto')).toBe(false);
  });
});

// MB3-E13 H-B7 · el foco durante y después del cálculo. Al pulsar «Calcular el cortante requerido» el botón se deshabilita 11 a 16 s: el navegador le quita el foco y caía en <body>
// (el siguiente Tab volvía al primer campo, y al terminar nadie lo devolvía al diálogo). Ahora el foco pasa a «Cancelar» al empezar y, al terminar, al resultado (o al error); si
// se cancela, vuelve a «Calcular». Sin DOM: un `document` mínimo registra a quién se enfoca por su id.
describe('WallToSlopeDialog03 · foco (H-B7)', () => {
  const focused: string[] = [];
  afterEach(() => {
    vi.unstubAllGlobals();
    focused.length = 0;
  });
  const track = (): void => {
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('document', { activeElement: null, getElementById: (id: string) => ({ focus: () => void focused.push(id) }) });
  };
  const holdAt = (n: number) => {
    let calls = 0;
    return (request: Parameters<typeof answer>[0]) => (++calls === n ? undefined : answer(request));
  };
  const idOf = (m: Mounted, testId: string): string => {
    const id = byId(m, testId).props.id as unknown;
    expect(typeof id, `«${testId}» lleva un id al que se le pueda pasar el foco`).toBe('string');
    return id as string;
  };

  it('abrir el diálogo no mueve el foco (lo toma el título, como siempre)', () => {
    track();
    open();
    expect(focused).toEqual([]);
  });

  it('al calcular, el foco pasa a «Cancelar» (el botón «Calcular» se deshabilita) y no queda en <body>', async () => {
    track();
    const { m, workers } = open({}, holdAt(4));
    submit(m);
    await waitFor(m, () => workers[0]!.held.length === 1);
    m.act(() => {});
    expect(byId(m, 'bridge03-calculate').props.disabled).toBe(true);
    expect(focused.at(-1)).toBe(idOf(m, 'bridge03-cancel'));
    // los avances del progreso no vuelven a mover el foco
    const count = focused.length;
    m.act(() => {});
    expect(focused).toHaveLength(count);
  });

  it('al terminar, el foco va al resultado (una región enfocable con su nombre)', async () => {
    track();
    const { m } = open();
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    const result = byId(m, 'bridge03-result');
    expect(result.props.tabIndex).toBe(-1);
    expect(result.props['aria-label']).toBe('Resultado');
    expect(focused.at(-1)).toBe(idOf(m, 'bridge03-result'));
  });

  it('con «dado», el botón no se deshabilita y el foco también va al resultado', async () => {
    track();
    const { m } = open({ text: TRES });
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-result'));
    expect(focused.at(-1)).toBe(idOf(m, 'bridge03-result'));
  });

  it('un cálculo cancelado devuelve el foco a «Calcular»', async () => {
    track();
    const { m, workers } = open({}, holdAt(4));
    submit(m);
    await waitFor(m, () => workers[0]!.held.length === 1);
    press(m, 'bridge03-cancel');
    await waitFor(m, () => status(m) === 'Cálculo cancelado.');
    expect(focused.at(-1)).toBe(idOf(m, 'bridge03-calculate'));
  });

  it('un error del cálculo lleva el foco al aviso (role=alert, enfocable)', async () => {
    track();
    const { m } = open({}, (request) => ({ id: request.id, ok: false, error: 'modelo inválido' }));
    submit(m);
    await waitFor(m, () => has(m, 'bridge03-error'));
    const alert = byId(m, 'bridge03-error');
    expect(alert.props.tabIndex).toBe(-1);
    expect(focused.at(-1)).toBe(idOf(m, 'bridge03-error'));
  });
});
