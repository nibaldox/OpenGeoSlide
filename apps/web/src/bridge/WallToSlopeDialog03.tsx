// T3 · diálogo «Revisar la estabilidad global» del muro continuo anclado (MB3-E9 E-6). Se abre desde «Archivo ▸ Revisar la estabilidad global…» con todas las filas
// factibles; `WallApp` lo pide con `import()` (chunk propio) solo al abrirlo, y es el único archivo que importa el puente 0.3 (`wallToSlope03`, `requiredShear03` y
// `anchoredWall`, a través de `wallToSlope03.dialog.run.ts`: `anchoredWall.inert.test.ts`).
//
// Opciones (lo demás va con los valores por omisión del puente): empotramiento (el del documento por omisión), cortante «dado» (`wall.shear_capacity` del documento)
// o «calcular el requerido» con un FS objetivo (1,3), y resistencia drenada o no drenada (esta solo si algún estrato tiene `undrained_strength`).
//
// Motor propio: al abrirse crea SU `EngineClient` (nunca el del editor: cancelar termina el worker) y lo libera con `dispose()` al cerrar; cada cálculo tiene su
// `AbortController` (`BridgeSession`). El progreso va con role="status"; «Cancelar» detiene el cálculo y deja el diálogo abierto (sin cálculo en curso cierra el
// diálogo, como en el del 0.9); cerrar con un cálculo en curso lo cancela. «Abrir el talud» entrega `{ text, fileName }` a `onOpenSlope` (el talud 0.10 nace sin el
// bloque «Revisión del muro»: no hay `origin`).
//
// La lógica está en `wallToSlope03.dialog.ts` (pura) y `wallToSlope03.dialog.run.ts` (la sesión); aquí solo el estado de la pantalla y el marcado.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EngineClient } from '../engine/client';
import { Modal } from '../ui/Modal';
import { EngineText } from '../wall/anchored/engineText';
import type { AnchoredDialogProps } from '../wall/anchored/module';
import { bridgeInput, errorView, factsOf, initialForm, progressText, resultView, validateForm, type DialogForm, type FormErrors, type ResultView } from './wallToSlope03.dialog';
import { BridgeSession, type SessionClient } from './wallToSlope03.dialog.run';
import './bridge.css';

/** El worker del motor de taludes: el mismo archivo que usa el editor, pero un cliente (y un worker) propios. */
const ownClient = (): SessionClient => new EngineClient(() => new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' }));

type Phase =
  | { kind: 'idle' }
  | { kind: 'running'; progress: string | null }
  | { kind: 'cancelled' }
  | { kind: 'done'; view: ResultView }
  | { kind: 'error'; message: string; path: string | null };

function statusText(phase: Phase): string {
  if (phase.kind === 'running') return phase.progress ?? 'Calculando…';
  if (phase.kind === 'done') return phase.view.kind === 'unreachable' ? 'Ningún cortante basta.' : 'Cálculo terminado.';
  return phase.kind === 'cancelled' ? 'Cálculo cancelado.' : '';
}

export default function WallToSlopeDialog03({
  text,
  report,
  onCancel,
  onOpenSlope,
  onGoToField,
  createClient = ownClient,
}: AnchoredDialogProps & {
  /** Crea el `EngineClient` propio del diálogo (por omisión, con su worker); las pruebas inyectan workers falsos. */
  createClient?: () => SessionClient;
}) {
  const uid = useId();
  const doc = useMemo(() => JSON.parse(text) as Record<string, unknown>, [text]);
  const facts = useMemo(() => factsOf(text)!, [text]);
  const [form, setForm] = useState<DialogForm>(() => initialForm(facts));
  const [attempted, setAttempted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [opening, setOpening] = useState(false);
  const session = useRef<BridgeSession | null>(null);
  const runId = useRef(0);

  // El cliente propio nace al abrir el diálogo y se libera al cerrarlo (con un cálculo en curso, lo cancela).
  useEffect(() => {
    const s = new BridgeSession(createClient);
    session.current = s;
    return () => {
      runId.current += 1;
      s.dispose();
      session.current = null;
    };
    // `createClient` es fijo durante la vida del diálogo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const errors: FormErrors = attempted ? validateForm(form, facts) : {};
  const running = phase.kind === 'running';
  const id = (name: string): string => `${uid}-${name}`;

  // El foco no se pierde durante el cálculo (H-B7): «Calcular» se deshabilita 11 a 16 s y el navegador lo dejaba en <body>. Al empezar pasa a «Cancelar» (lo único que se puede
  // hacer mientras corre), al terminar va al resultado o al error y, si se canceló, vuelve a «Calcular». Solo cambia con el tipo de fase: los avances del progreso no lo mueven.
  useEffect(() => {
    const target = { running: 'cancel', done: 'result', error: 'error', cancelled: 'calculate' }[phase.kind as string];
    if (target && typeof document !== 'undefined') document.getElementById(id(target))?.focus();
    // `id` solo depende de `uid`, fijo durante la vida del diálogo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.kind]);
  const change = (patch: Partial<DialogForm>): void => {
    setForm((f) => ({ ...f, ...patch }));
    // un resultado de otras opciones ya no vale: el talud que se abre es el que se ve
    if (phase.kind === 'done' || phase.kind === 'error') setPhase({ kind: 'idle' });
  };

  async function calculate(): Promise<void> {
    setAttempted(true);
    const s = session.current;
    if (s === null || Object.keys(validateForm(form, facts)).length > 0) return;
    const id = (runId.current += 1);
    setPhase({ kind: 'running', progress: null });
    const outcome = await s.run(bridgeInput(doc, form, facts), report, (p) => {
      if (runId.current === id) setPhase({ kind: 'running', progress: progressText(p) });
    });
    if (runId.current !== id) return;
    if (outcome.kind === 'cancelled') setPhase({ kind: 'cancelled' });
    else if (outcome.kind === 'error') setPhase({ kind: 'error', ...errorView(outcome.error) });
    else setPhase({ kind: 'done', view: resultView(outcome.result, facts.slug) });
  }

  async function openSlope(open: { text: string; fileName: string }): Promise<void> {
    setOpening(true);
    const opened = await onOpenSlope(open);
    setOpening(false);
    if (opened) onCancel();
  }

  const described = (name: keyof FormErrors, extra?: string): string | undefined =>
    [errors[name] ? id(`${name}-error`) : null, extra ?? null].filter(Boolean).join(' ') || undefined;
  const view = phase.kind === 'done' ? phase.view : null;

  return (
    <Modal title="Revisar la estabilidad global" onCancel={onCancel}>
      <form
        className="br3-body"
        data-testid="bridge-dialog-03"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void calculate();
        }}
      >
        <p className="muted small">
          Crea un talud nuevo para revisar la estabilidad global del muro con el motor de taludes, sin cambiar el muro. El muro es una tablestaca pasiva con una fuerza de
          corte y los anclajes son refuerzos con la carga de diseño del informe. El cortante requerido es el menor que da el FS objetivo en ese talud: no es una capacidad
          del muro. El talud se abre en lugar del muro y no lleva el bloque «Revisión del muro».
        </p>

        <div className="br3-field">
          <label htmlFor={id('embedment')}>Empotramiento bajo el sello (m)</label>
          <input
            id={id('embedment')}
            data-testid="bridge03-embedment"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={form.embedment}
            disabled={running}
            aria-invalid={errors.embedment ? true : undefined}
            aria-describedby={described('embedment', id('embedment-hint'))}
            onChange={(e) => change({ embedment: e.target.value })}
          />
          <p id={id('embedment-hint')} className="muted small">
            Por omisión, el del documento.
          </p>
          {errors.embedment ? (
            <p id={id('embedment-error')} className="br3-error">
              {errors.embedment}
            </p>
          ) : null}
        </div>

        <fieldset className="br3-group" disabled={running}>
          <legend>Cortante del muro en el talud</legend>
          <label className="br3-option">
            <input
              type="radio"
              name={id('shear')}
              data-testid="bridge03-shear-given"
              checked={form.shear === 'given'}
              disabled={facts.givenShear === null}
              aria-describedby={facts.givenShear === null ? id('shear-hint') : undefined}
              onChange={() => change({ shear: 'given' })}
            />
            <span>Dado{facts.givenShear === null ? '' : `: ${String(facts.givenShear).replace('.', ',')} kN/m (del documento)`}</span>
          </label>
          <label className="br3-option">
            <input type="radio" name={id('shear')} data-testid="bridge03-shear-required" checked={form.shear === 'required'} onChange={() => change({ shear: 'required' })} />
            <span>Calcular el requerido</span>
          </label>
          {facts.givenShear === null ? (
            <p id={id('shear-hint')} className="muted small">
              El documento no trae la capacidad de corte del muro: calcule el cortante requerido.
            </p>
          ) : null}
          {errors.shear ? (
            <p id={id('shear-error')} className="br3-error">
              {errors.shear}
            </p>
          ) : null}
          {form.shear === 'required' ? (
            <div className="br3-field">
              <label htmlFor={id('fs')}>FS objetivo</label>
              <input
                id={id('fs')}
                data-testid="bridge03-fs-target"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={form.fsTarget}
                aria-invalid={errors.fsTarget ? true : undefined}
                aria-describedby={described('fsTarget')}
                onChange={(e) => change({ fsTarget: e.target.value })}
              />
              {errors.fsTarget ? (
                <p id={id('fsTarget-error')} className="br3-error">
                  {errors.fsTarget}
                </p>
              ) : null}
            </div>
          ) : null}
        </fieldset>

        <fieldset className="br3-group" disabled={running}>
          <legend>Resistencia del suelo</legend>
          <label className="br3-option">
            <input type="radio" name={id('strength')} data-testid="bridge03-strength-drained" checked={form.strength === 'drained'} onChange={() => change({ strength: 'drained' })} />
            <span>Drenada (φ′, con c′ = 0)</span>
          </label>
          <label className="br3-option">
            <input
              type="radio"
              name={id('strength')}
              data-testid="bridge03-strength-undrained"
              checked={form.strength === 'undrained'}
              disabled={!facts.hasUndrained}
              aria-describedby={facts.hasUndrained ? undefined : id('strength-hint')}
              onChange={() => change({ strength: 'undrained' })}
            />
            <span>No drenada (los estratos con resistencia no drenada)</span>
          </label>
          {facts.hasUndrained ? null : (
            <p id={id('strength-hint')} className="muted small">
              Ningún estrato tiene resistencia no drenada.
            </p>
          )}
          {errors.strength ? (
            <p id={id('strength-error')} className="br3-error">
              {errors.strength}
            </p>
          ) : null}
        </fieldset>

        <p role="status" aria-atomic="true" data-testid="bridge03-status" className="br3-status">
          {statusText(phase)}
        </p>

        {running ? (
          <p className="muted small" data-testid="bridge03-wait">
            Puede tardar unas decenas de segundos: cada evaluación corre el motor de taludes en un proceso aparte.
          </p>
        ) : null}

        {phase.kind === 'error' ? (
          <div role="alert" id={id('error')} tabIndex={-1} className="br3-alert" data-testid="bridge03-error">
            <p>
              <EngineText text={phase.message} />
            </p>
            {phase.path !== null ? (
              <button type="button" data-testid="bridge03-goto" onClick={() => onGoToField(phase.path!)}>
                Ir al campo
              </button>
            ) : null}
          </div>
        ) : null}

        {view !== null ? (
          <section aria-label="Resultado" id={id('result')} tabIndex={-1} className="br3-result" data-testid="bridge03-result" data-kind={view.kind}>
            <dl>
              {view.rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {view.notes.length > 0 ? (
              <ul className="br3-notes" data-testid="bridge03-notes" aria-label="Notas del puente">
                {view.notes.map((note) => (
                  <li key={note}>
                    <EngineText text={note} />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <div className="ep-actions br3-actions">
          {view !== null && view.open !== null ? (
            <button type="button" className="primary" data-testid="bridge03-open" disabled={opening} onClick={() => void openSlope(view.open!)}>
              Abrir el talud
            </button>
          ) : null}
          <button type="submit" id={id('calculate')} className={view?.open ? undefined : 'primary'} data-testid="bridge03-calculate" disabled={running}>
            {form.shear === 'required' ? 'Calcular el cortante requerido' : 'Preparar el talud'}
          </button>
          <button
            type="button"
            id={id('cancel')}
            data-testid="bridge03-cancel"
            title={running ? 'Detiene el cálculo y deja abierto el diálogo' : 'Cierra el diálogo'}
            onClick={() => (running ? session.current?.cancel() : onCancel())}
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
