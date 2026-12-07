import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ProbDist, ProbMode, ProbabilisticSpec, ReliabilityMethod } from '../../engine/types';
import { fieldSelector } from '../app/issueNav';
import { probParamOf, validateProbabilistic, type ProbIssue } from '../state/probabilistic';
import type { EditorStore, ModelDoc } from '../types';
import { applyCommands } from './dispatch';
import { ErrorList, LabeledField, PanelSection } from './Fields';
import { describedByIds } from './fieldA11y';
import { setPendingDraft } from './forms';
import {
  COV_REFERENCE,
  DEFAULT_POINTS,
  DEFAULT_SPAN_SD,
  PROB_DIST_OPTIONS,
  PROB_HELP,
  PROB_METHOD_OPTIONS,
  PROB_MODE_OPTIONS,
  addCorrelation,
  addVariable,
  changeDistribution,
  changeMethod,
  correlationFromForm,
  correlationToForm,
  costText,
  initialProbabilistic,
  kindOptions,
  materialOptionLabel,
  newVariable,
  nextFreePair,
  paramOptions,
  probParamUnit,
  probabilisticCommand,
  reliabilityFromForm,
  reliabilityToForm,
  removeCorrelation,
  removeVariable,
  replaceCorrelation,
  replaceVariable,
  retarget,
  sensitivityFromForm,
  sensitivityToForm,
  variableFromForm,
  variableStats,
  variableStatsText,
  targetOfForm,
  waterLineOptions,
  withWaterLine,
  variableToForm,
  type TargetKind,
  type VariableForm,
} from './probabilityForm';
import { useDraft, useStoreSelector } from './useStoreSelector';
import './probability.css';

// Panel «Probabilidad» del paso Análisis (v0.9, F9.8, M2-WA): variables aleatorias (campo apuntado filtrado por el `model` del material, distribución,
// desviación o rango, truncamiento y fuente), correlaciones, confiabilidad (método, muestras, semilla y modo) y sensibilidad. Cada campo tiene su
// `<label>`, su ayuda enlazada con `aria-describedby` y su `data-path` (el puntero JSON del dato, que usa Diagnósticos para llevar el foco).
// Los errores son los del motor (`validateProbabilistic`: los textos E-01 a E-22) y salen junto al campo que los causa.

const BASE = '/analysis/probabilistic';

/** Registro del borrador de una parte del panel en el canal de borradores sin aplicar (la etiqueta es la que ve «Cambios sin aplicar»). */
function useDraftRegistration(store: EditorStore, key: string, label: string, pending: boolean): void {
  useEffect(() => {
    setPendingDraft(store, key, pending ? label : null);
    return () => setPendingDraft(store, key, null);
  }, [store, key, label, pending]);
}

/** Selector con etiqueta visible, ayuda enlazada y error: la contraparte de `LabeledField` para listas cerradas. */
function SelectField(props: {
  label: string;
  scope?: string;
  value: string;
  options: readonly { value: string; label: string; disabled?: boolean; reason?: string }[];
  onChange: (value: string) => void;
  path?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  title?: string;
}) {
  const base = useId();
  const hintId = `${base}-hint`;
  const errorId = `${base}-err`;
  return (
    <div className="field ep-field">
      <label htmlFor={`${base}-in`}>
        {props.scope ? <span className="visually-hidden">{props.scope}: </span> : null}
        {props.label}
      </label>
      {props.hint ? (
        <span id={hintId} className="muted small">
          {props.hint}
        </span>
      ) : null}
      <select
        id={`${base}-in`}
        value={props.value}
        data-path={props.path}
        disabled={props.disabled}
        title={props.title}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedByIds({ hintId, errorId }, { hint: Boolean(props.hint), error: Boolean(props.error) })}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} title={o.reason}>
            {o.label}
            {o.reason && o.disabled ? ` (${o.reason.toLowerCase()})` : ''}
          </option>
        ))}
      </select>
      {props.error ? (
        <span id={errorId} className="ep-error" role="alert">
          {props.error}
        </span>
      ) : null}
    </div>
  );
}

function CheckField(props: { label: string; checked: boolean; onChange: (on: boolean) => void; path?: string; describedBy?: string; disabled?: boolean; title?: string }) {
  const id = useId();
  return (
    <div className="checkbox" title={props.title}>
      <input id={id} type="checkbox" data-path={props.path} checked={props.checked} disabled={props.disabled} aria-describedby={props.describedBy} onChange={(e) => props.onChange(e.target.checked)} />
      <label htmlFor={id}>{props.label}</label>
    </div>
  );
}

const at = (issues: readonly ProbIssue[], path: string): string | undefined => issues.find((i) => i.path === path)?.text;

// ───────────────────────── Ayuda del panel ─────────────────────────

function ProbabilityHelp() {
  return (
    <details className="pp-help" data-testid="prob-help">
      <summary>Ayuda: cómo se usa</summary>
      <p>
        Cada variable aleatoria parte del <strong>valor del modelo</strong> (la cohesión del material, el kh del sismo, 0 para el desplazamiento de la
        piezométrica). Usted agrega la dispersión: la desviación estándar, o el rango en la uniforme y la triangular. El valor del modelo es la media solo en la
        normal y la lognormal sin truncar; en la triangular es la moda, en la uniforme es un punto del rango y con truncamiento la media de la distribución
        es otra. El análisis determinista se hace en los valores del modelo; la media y la desviación de la distribución que se muestrea se leen en cada variable.
      </p>
      <ul>
        <li>
          <strong>Monte Carlo</strong> y <strong>hipercubo latino</strong> evalúan la superficie con muestras; con la misma semilla el resultado se repite exacto.
          La PoF es el conteo de muestras con FS menor que 1.
        </li>
        <li>
          <strong>Taylor (FOSM)</strong> es el método de Duncan (2000): evalúa la superficie 2n + 1 veces, en los valores del modelo y con un paso de una desviación
          nominal por variable, y da β (normal y lognormal), sin PoF por conteo. Si una variable está truncada o es asimétrica, avisa que su β puede diferir del de
          Monte Carlo y LHS.
        </li>
        <li>
          El <strong>truncamiento</strong> corta la distribución por su función acumulada, sin rechazo ni masa en los bordes. Además, cada parámetro tiene su dominio
          físico: φ en [0, 89]°, ru y kh en [0, 1), GSI en [0, 100], D en [0, 1], y γ, σci y mi mayores que 0.
        </li>
        <li>
          <strong>Superficie fija</strong> evalúa la superficie crítica del análisis determinista (o la superficie fija del documento); <strong>búsqueda en cada
          muestra</strong> repite la búsqueda completa y es mucho más lenta.
        </li>
        <li>
          La <strong>sensibilidad</strong> mueve una variable a la vez con las demás en su valor del modelo. Su orden depende de los rangos elegidos.
        </li>
        <li>Una variable de material sin fuente se marca con una nota: cite de dónde sale la dispersión.</li>
      </ul>
      <p className="muted small">
        Orientación del coeficiente de variación (CV = desviación ÷ media), de la bibliografía; no sustituye los datos del sitio:
      </p>
      <table className="ep-table pp-cov">
        <caption className="visually-hidden">Rangos de referencia del coeficiente de variación</caption>
        <thead>
          <tr>
            <th scope="col">Parámetro</th>
            <th scope="col">CV</th>
            <th scope="col">Fuente</th>
          </tr>
        </thead>
        <tbody>
          {COV_REFERENCE.map((r) => (
            <tr key={r.quantity}>
              <th scope="row">{r.quantity}</th>
              <td>{r.range}</td>
              <td>{r.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

// ───────────────────────── Variables ─────────────────────────

function VariableCard({ store, doc, spec, index, issues, onRemove }: {
  store: EditorStore;
  doc: ModelDoc;
  spec: ProbabilisticSpec;
  index: number;
  issues: readonly ProbIssue[];
  onRemove: (index: number) => void;
}) {
  const variable = spec.variables[index]!;
  const [form, setForm, reset] = useDraft(() => variableToForm(variable), [variable]);
  const outcome = variableFromForm(form);
  const errors = outcome.ok ? {} : outcome.errors;
  const pending = !outcome.ok && JSON.stringify(form) !== JSON.stringify(variableToForm(variable));
  const shown = variable.id !== '' ? variable.id : String(index + 1);
  const scope = `Variable ${shown}`;
  useDraftRegistration(store, `analysis:prob:var:${index}`, `Probabilidad: variable ${shown}`, pending);

  const vb = `${BASE}/variables/${index}`;
  const mine = issues.filter((i) => i.path.startsWith(`${vb}/`) || i.path === vb);
  // Los campos que ya muestran su propio error (E19d.9, R-U-08): ni el selector de distribución ni los de material y parámetro lo repiten en la lista de la tarjeta.
  const fieldPaths = new Set([`${vb}/id`, `${vb}/dist`, `${vb}/target/material`, `${vb}/target/param`, `${vb}/target/piezometric`, `${vb}/sd`, `${vb}/min`, `${vb}/max`]);
  const cardErrors = Object.fromEntries(mine.filter((i) => !fieldPaths.has(i.path)).map((i) => [i.path, i.text]));
  const commitWith = (next: VariableForm): void => {
    const r = variableFromForm(next);
    if (r.ok && JSON.stringify(r.value) !== JSON.stringify(variable)) applyCommands(store, 'Editar la variable aleatoria', [probabilisticCommand(replaceVariable(spec, index, r.value))]);
  };
  const change = (next: VariableForm): void => {
    setForm(next);
    commitWith(next);
  };

  const param = probParamOf(targetOfForm(form));
  const unit = probParamUnit(param, doc.units);
  const stats = variableStats(doc, variable);
  const kinds = kindOptions(doc, spec, index);
  const materialOptions = doc.materials.map((m) => ({ value: m.id, label: materialOptionLabel(m) }));
  if (form.kind === 'material' && !doc.materials.some((m) => m.id === form.material)) materialOptions.push({ value: form.material, label: `${form.material} (no existe)` });
  const params = paramOptions(doc, spec, form.material, index);
  if (form.kind === 'material' && form.param !== '' && !params.some((p) => p.value === form.param)) {
    params.push({ value: form.param, label: `${form.param} (no admitido)`, disabled: false });
  }
  // F10.9: con líneas con nombre (o una ya elegida) el desplazamiento dice cuál línea se mueve; sin elección, la línea por defecto como en la v0.9.
  const lineOptions = waterLineOptions(doc, spec, index);
  if (form.piezometric !== undefined && !lineOptions.some((o) => o.value === form.piezometric)) lineOptions.push({ value: form.piezometric, label: `Línea «${form.piezometric}» (no existe)`, disabled: false });
  const showLines = form.kind === 'water' && (lineOptions.length > 1 || form.piezometric !== undefined);
  const isSd = form.dist === 'normal' || form.dist === 'lognormal';
  const statsText = variableStatsText(stats, form.dist, unit ?? '');
  const hasSource = (variable.source ?? '').trim() !== '';

  return (
    <fieldset className="ep-card pp-var" data-testid={`prob-variable-${shown}`}>
      <legend>Variable {shown}</legend>
      <div className="ep-grid">
        <LabeledField
          label="Identificador"
          scope={scope}
          mode="text"
          path={`${vb}/id`}
          value={form.id}
          hint={PROB_HELP.id}
          error={at(issues, `${vb}/id`)}
          onChange={(v) => setForm({ ...form, id: v })}
          onCommit={() => commitWith(form)}
          onReset={reset}
        />
        <SelectField
          label="Campo aleatorio"
          scope={scope}
          path={`${vb}/target`}
          value={form.kind}
          options={kinds}
          hint={PROB_HELP.target}
          onChange={(v) => {
            const kind = v as TargetKind;
            // La primera línea libre: la de por defecto si se puede y, si no, la primera con nombre.
            const piezometric = kind === 'water' ? waterLineOptions(doc, spec, index).find((o) => !o.disabled)?.value : undefined;
            const material = kind === 'material' ? (doc.materials.find((m) => paramOptions(doc, spec, m.id, index).some((o) => !o.disabled))?.id ?? doc.materials[0]?.id ?? '') : '';
            const param = kind === 'material' ? (paramOptions(doc, spec, material, index).find((o) => !o.disabled)?.value ?? '') : '';
            change(retarget(withWaterLine({ ...form, kind, material, param }, piezometric), doc));
          }}
        />
        {showLines ? (
          <SelectField
            label="Línea piezométrica"
            scope={scope}
            path={`${vb}/target/piezometric`}
            value={form.piezometric ?? ''}
            options={lineOptions}
            hint={PROB_HELP.piezometric}
            error={at(issues, `${vb}/target/piezometric`)}
            onChange={(id) => change(retarget(withWaterLine(form, id), doc))}
          />
        ) : null}
        {form.kind === 'material' ? (
          <>
            <SelectField
              label="Material"
              scope={scope}
              path={`${vb}/target/material`}
              value={form.material}
              options={materialOptions}
              hint={PROB_HELP.material}
              error={at(issues, `${vb}/target/material`)}
              onChange={(material) => {
                const opts = paramOptions(doc, spec, material, index);
                const keep = opts.find((o) => o.value === form.param && !o.disabled);
                const param = keep?.value ?? opts.find((o) => !o.disabled)?.value ?? '';
                change(retarget({ ...form, material, param }, doc));
              }}
            />
            <SelectField
              label="Parámetro"
              scope={scope}
              path={`${vb}/target/param`}
              value={form.param}
              options={params}
              hint={PROB_HELP.param}
              error={at(issues, `${vb}/target/param`)}
              onChange={(p) => change(retarget({ ...form, param: p }, doc))}
            />
          </>
        ) : null}
      </div>
      <p className="pp-stats ep-num" data-testid="prob-stats">
        {statsText}
      </p>
      <p className="muted small">{PROB_HELP.mean}</p>
      <div className="ep-grid">
        <SelectField
          label="Distribución"
          scope={scope}
          path={`${vb}/dist`}
          value={form.dist}
          options={PROB_DIST_OPTIONS}
          hint={PROB_HELP.dist}
          error={at(issues, `${vb}/dist`)}
          onChange={(v) => change(changeDistribution(form, v as ProbDist, doc))}
        />
        {isSd ? (
          <LabeledField
            label="Desviación estándar"
            scope={scope}
            unit={unit}
            path={`${vb}/sd`}
            value={form.sd}
            hint={PROB_HELP.sd}
            error={at(issues, `${vb}/sd`) ?? ('sd' in errors ? errors.sd : undefined)}
            onChange={(v) => setForm({ ...form, sd: v })}
            onCommit={() => commitWith(form)}
            onReset={reset}
          />
        ) : null}
        <LabeledField
          label={isSd ? 'Truncar desde (opcional)' : 'Mínimo'}
          scope={scope}
          unit={unit}
          path={`${vb}/min`}
          value={form.min}
          hint={isSd ? PROB_HELP.truncMin : PROB_HELP.rangeRequired}
          error={at(issues, `${vb}/min`) ?? ('min' in errors ? errors.min : undefined)}
          onChange={(v) => setForm({ ...form, min: v })}
          onCommit={() => commitWith(form)}
          onReset={reset}
        />
        <LabeledField
          label={isSd ? 'Truncar hasta (opcional)' : 'Máximo'}
          scope={scope}
          unit={unit}
          path={`${vb}/max`}
          value={form.max}
          hint={isSd ? PROB_HELP.truncMax : PROB_HELP.rangeRequired}
          error={at(issues, `${vb}/max`) ?? ('max' in errors ? errors.max : undefined)}
          onChange={(v) => setForm({ ...form, max: v })}
          onCommit={() => commitWith(form)}
          onReset={reset}
        />
      </div>
      <LabeledField
        label="Fuente"
        scope={scope}
        mode="text"
        path={`${vb}/source`}
        value={form.source}
        hint={PROB_HELP.source}
        onChange={(v) => setForm({ ...form, source: v })}
        onCommit={() => commitWith(form)}
        onReset={reset}
      />
      {form.kind === 'material' && !hasSource ? (
        <p className="ep-note small" data-testid="prob-no-source">
          Sin fuente: cite de dónde sale la dispersión de esta variable.
        </p>
      ) : null}
      <ErrorList errors={cardErrors} />
      {pending ? (
        <p className="ep-note small" role="status" data-testid="prob-variable-pending">
          Hay cambios de esta variable sin aplicar al modelo: corrija los errores para guardarlos.{' '}
          <button type="button" className="link-button" aria-label={`Descartar cambios de la variable ${shown}`} onClick={reset}>
            Descartar cambios
          </button>
        </p>
      ) : null}
      <div className="ep-actions">
        <button type="button" aria-label={`Quitar la variable ${shown}`} onClick={() => onRemove(index)}>
          Quitar
        </button>
      </div>
    </fieldset>
  );
}

// ───────────────────────── Correlaciones ─────────────────────────

function CorrelationRow({ store, spec, index, issues, onRemove }: { store: EditorStore; spec: ProbabilisticSpec; index: number; issues: readonly ProbIssue[]; onRemove: (index: number) => void }) {
  const c = spec.correlations![index]!;
  const [form, setForm, reset] = useDraft(() => correlationToForm(c), [c]);
  const outcome = correlationFromForm(form);
  const errors = outcome.ok ? {} : outcome.errors;
  const pending = !outcome.ok && JSON.stringify(form) !== JSON.stringify(correlationToForm(c));
  const scope = `Correlación ${index + 1}`;
  useDraftRegistration(store, `analysis:prob:corr:${index}`, `Probabilidad: correlación ${index + 1}`, pending);
  const cb = `${BASE}/correlations/${index}`;
  const ids = spec.variables.map((v) => v.id);
  const options = (current: string) => {
    const list = ids.filter((x) => x !== '').map((x) => ({ value: x, label: x }));
    if (!list.some((o) => o.value === current)) list.push({ value: current, label: `${current} (no existe)` });
    return list;
  };
  const commitWith = (next: typeof form): void => {
    const r = correlationFromForm(next);
    if (r.ok && JSON.stringify(r.value) !== JSON.stringify(c)) applyCommands(store, 'Editar la correlación', [probabilisticCommand(replaceCorrelation(spec, index, r.value))]);
  };
  return (
    <fieldset className="ep-card pp-corr" data-testid={`prob-correlation-${index + 1}`}>
      <legend>Correlación {index + 1}</legend>
      <div className="ep-grid">
        <SelectField label="Variable A" scope={scope} path={`${cb}/a`} value={form.a} options={options(form.a)} error={at(issues, `${cb}/a`)} onChange={(a) => { const next = { ...form, a }; setForm(next); commitWith(next); }} />
        <SelectField label="Variable B" scope={scope} path={`${cb}/b`} value={form.b} options={options(form.b)} error={at(issues, `${cb}/b`)} onChange={(b) => { const next = { ...form, b }; setForm(next); commitWith(next); }} />
        <LabeledField
          label="Coeficiente ρ"
          scope={scope}
          path={`${cb}/rho`}
          value={form.rho}
          hint={PROB_HELP.correlation}
          error={at(issues, `${cb}/rho`) ?? ('rho' in errors ? errors.rho : undefined)}
          onChange={(v) => setForm({ ...form, rho: v })}
          onCommit={() => commitWith(form)}
          onReset={reset}
        />
      </div>
      <div className="ep-actions">
        <button type="button" aria-label={`Quitar la correlación ${index + 1}`} onClick={() => onRemove(index)}>
          Quitar
        </button>
      </div>
    </fieldset>
  );
}

function CorrelationsSection({ store, spec, issues }: { store: EditorStore; spec: ProbabilisticSpec; issues: readonly ProbIssue[] }) {
  const list = spec.correlations ?? [];
  const pair = nextFreePair(spec);
  const sectionError = at(issues, `${BASE}/correlations`);
  const noteId = useId();
  return (
    <fieldset className="field pp-section" data-testid="prob-correlations">
      <legend>Correlaciones</legend>
      <p id={noteId} className="muted small">
        Sin pares, las variables son independientes. La cohesión y el ángulo de fricción suelen correlacionarse con signo negativo.
      </p>
      {list.map((_, i) => (
        <CorrelationRow key={i} store={store} spec={spec} index={i} issues={issues} onRemove={(k) => applyCommands(store, 'Quitar la correlación', [probabilisticCommand(removeCorrelation(spec, k))])} />
      ))}
      {sectionError ? (
        <p className="ep-error" role="alert">
          {sectionError}
        </p>
      ) : null}
      <div className="ep-actions">
        <button
          type="button"
          data-path={`${BASE}/correlations`}
          disabled={pair === null}
          title={pair === null ? (spec.variables.length < 2 ? 'Necesita al menos dos variables' : 'Todos los pares ya tienen correlación') : 'Agregar una correlación entre dos variables'}
          aria-describedby={noteId}
          onClick={() => applyCommands(store, 'Agregar una correlación', [probabilisticCommand(addCorrelation(spec))])}
        >
          Agregar correlación
        </button>
      </div>
    </fieldset>
  );
}

// ───────────────────────── Confiabilidad ─────────────────────────

function ReliabilitySection({ store, doc, spec, issues }: { store: EditorStore; doc: ModelDoc; spec: ProbabilisticSpec; issues: readonly ProbIssue[] }) {
  const rel = spec.reliability ?? null;
  const [form, setForm, reset] = useDraft(() => (rel ? reliabilityToForm(rel) : null), [rel]);
  const outcome = form ? reliabilityFromForm(form) : null;
  const errors = outcome && !outcome.ok ? outcome.errors : {};
  const pending = form !== null && outcome !== null && !outcome.ok && JSON.stringify(form) !== JSON.stringify(rel ? reliabilityToForm(rel) : null);
  useDraftRegistration(store, 'analysis:prob:rel', 'Probabilidad: confiabilidad', pending);
  const rb = `${BASE}/reliability`;
  const hasSearch = doc.analysis.search != null;
  const methods = (doc.analysis.methods ?? ['bishop']).length;
  const apply = (next: ProbabilisticSpec): void => applyCommands(store, 'Editar la confiabilidad', [probabilisticCommand(next)]);
  const commitWith = (next: NonNullable<typeof form>): void => {
    const r = reliabilityFromForm(next);
    if (r.ok && JSON.stringify(r.value) !== JSON.stringify(rel)) apply({ ...spec, reliability: r.value });
  };
  const cost = costText(spec, methods);
  const taylor = form?.method === 'taylor';
  const noteId = useId();
  return (
    <fieldset className="field pp-section" data-testid="prob-reliability">
      <legend>Confiabilidad</legend>
      <CheckField
        label="Calcular la confiabilidad (PoF y β)"
        checked={rel !== null}
        path={rb}
        describedBy={noteId}
        onChange={(on) => {
          const next: ProbabilisticSpec = { ...spec };
          if (on) next.reliability = changeMethod(null, 'monte_carlo');
          else delete next.reliability;
          apply(next);
        }}
      />
      <span id={noteId} className="muted small">
        Con Monte Carlo y el hipercubo latino la PoF sale por conteo; con Taylor, de β.
      </span>
      {form !== null ? (
        <>
          <div className="ep-grid">
            <SelectField
              label="Método"
              path={`${rb}/method`}
              value={form.method}
              options={PROB_METHOD_OPTIONS}
              hint={PROB_HELP.method}
              error={at(issues, `${rb}/method`)}
              onChange={(m) => apply({ ...spec, reliability: changeMethod(rel, m as ReliabilityMethod) })}
            />
            {!taylor ? (
              <>
                <LabeledField
                  label="Muestras"
                  path={`${rb}/samples`}
                  value={form.samples}
                  placeholder="1000"
                  hint={PROB_HELP.samples}
                  error={at(issues, `${rb}/samples`) ?? ('samples' in errors ? errors.samples : undefined)}
                  onChange={(v) => setForm({ ...form, samples: v })}
                  onCommit={() => commitWith(form)}
                  onReset={reset}
                />
                <LabeledField
                  label="Semilla"
                  path={`${rb}/seed`}
                  value={form.seed}
                  placeholder="0"
                  hint={PROB_HELP.seed}
                  error={at(issues, `${rb}/seed`) ?? ('seed' in errors ? errors.seed : undefined)}
                  onChange={(v) => setForm({ ...form, seed: v })}
                  onCommit={() => commitWith(form)}
                  onReset={reset}
                />
                <SelectField
                  label="Modo"
                  path={`${rb}/mode`}
                  value={form.mode}
                  options={PROB_MODE_OPTIONS.map((o) => (o.value === 'search_per_sample' && !hasSearch ? { ...o, disabled: true, reason: 'requiere una búsqueda en el paso Búsqueda' } : o))}
                  hint={PROB_HELP.mode}
                  error={at(issues, `${rb}/mode`)}
                  onChange={(mode) => {
                    const next = { ...form, mode: mode as ProbMode };
                    setForm(next);
                    commitWith(next);
                  }}
                />
              </>
            ) : null}
          </div>
          {!taylor ? (
            <CheckField
              label="Guardar las muestras en el resultado"
              checked={form.store_samples}
              path={`${rb}/store_samples`}
              onChange={(on) => {
                const next = { ...form, store_samples: on };
                setForm(next);
                commitWith(next);
              }}
            />
          ) : null}
          {cost ? (
            <p className="muted small" data-testid="prob-cost">
              {cost}
            </p>
          ) : null}
        </>
      ) : null}
    </fieldset>
  );
}

// ───────────────────────── Sensibilidad ─────────────────────────

function SensitivitySection({ store, spec, issues }: { store: EditorStore; spec: ProbabilisticSpec; issues: readonly ProbIssue[] }) {
  const sens = spec.sensitivity ?? null;
  const [form, setForm, reset] = useDraft(() => (sens ? sensitivityToForm(sens) : null), [sens]);
  const outcome = form ? sensitivityFromForm(form) : null;
  const errors = outcome && !outcome.ok ? outcome.errors : {};
  const pending = form !== null && outcome !== null && !outcome.ok && JSON.stringify(form) !== JSON.stringify(sens ? sensitivityToForm(sens) : null);
  useDraftRegistration(store, 'analysis:prob:sens', 'Probabilidad: sensibilidad', pending);
  const sb = `${BASE}/sensitivity`;
  const apply = (next: ProbabilisticSpec): void => applyCommands(store, 'Editar la sensibilidad', [probabilisticCommand(next)]);
  const commitWith = (next: NonNullable<typeof form>): void => {
    const r = sensitivityFromForm(next);
    if (r.ok && JSON.stringify(r.value) !== JSON.stringify(sens)) apply({ ...spec, sensitivity: r.value });
  };
  const noteId = useId();
  return (
    <fieldset className="field pp-section" data-testid="prob-sensitivity">
      <legend>Sensibilidad</legend>
      <CheckField
        label="Calcular la sensibilidad del FS a cada variable"
        checked={sens !== null}
        path={sb}
        describedBy={noteId}
        onChange={(on) => {
          const next: ProbabilisticSpec = { ...spec };
          if (on) next.sensitivity = { points: DEFAULT_POINTS, span_sd: DEFAULT_SPAN_SD };
          else delete next.sensitivity;
          apply(next);
        }}
      />
      <span id={noteId} className="muted small">
        {PROB_HELP.sensitivity}
      </span>
      {form !== null ? (
        <div className="ep-grid">
          <LabeledField
            label="Puntos por variable"
            path={`${sb}/points`}
            value={form.points}
            placeholder="11"
            hint={PROB_HELP.points}
            error={at(issues, `${sb}/points`) ?? ('points' in errors ? errors.points : undefined)}
            onChange={(v) => setForm({ ...form, points: v })}
            onCommit={() => commitWith(form)}
            onReset={reset}
          />
          <LabeledField
            label="Amplitud (desviaciones)"
            path={`${sb}/span_sd`}
            value={form.span_sd}
            placeholder="2"
            hint={PROB_HELP.span}
            error={at(issues, `${sb}/span_sd`) ?? ('span_sd' in errors ? errors.span_sd : undefined)}
            onChange={(v) => setForm({ ...form, span_sd: v })}
            onCommit={() => commitWith(form)}
            onReset={reset}
          />
        </div>
      ) : null}
    </fieldset>
  );
}

// ───────────────────────── Panel ─────────────────────────

export function ProbabilityPanel({ store }: { store: EditorStore }) {
  const doc = useStoreSelector(store, (s) => s.doc);
  const spec = doc.analysis.probabilistic ?? null;
  const issues = useMemo(() => validateProbabilistic(doc), [doc]);
  const noteId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const [focusAdd, setFocusAdd] = useState(false);
  // El foco pasa a lo que acaba de aparecer (el id de la variable nueva) o, al quitar, a «Agregar variable».
  useEffect(() => {
    if (focusPath !== null && typeof document !== 'undefined') {
      const el = document.querySelector<HTMLElement>(fieldSelector(focusPath));
      if (el) {
        el.focus();
        setFocusPath(null);
      }
    }
  }, [focusPath, spec]);
  useEffect(() => {
    if (focusAdd) {
      addRef.current?.focus();
      setFocusAdd(false);
    }
  }, [focusAdd, spec]);

  const next = spec ? newVariable(doc, spec) : null;
  const sectionIssues = (path: string): ReactNode => {
    const text = at(issues, path);
    return text ? (
      <p className="ep-error" role="alert">
        {text}
      </p>
    ) : null;
  };

  return (
    <PanelSection title="Probabilidad" className="pp-panel">
      <CheckField
        label="Incluir análisis probabilístico"
        checked={spec !== null}
        path={BASE}
        describedBy={noteId}
        onChange={(on) => {
          if (on) {
            const initial = initialProbabilistic(doc);
            applyCommands(store, 'Activar el análisis probabilístico', [probabilisticCommand(initial)]);
            if (initial.variables.length > 0) setFocusPath(`${BASE}/variables/0/id`);
          } else {
            applyCommands(store, 'Quitar el análisis probabilístico', [probabilisticCommand(null)]);
          }
        }}
      />
      <p id={noteId} className="muted small">
        {PROB_HELP.include}
      </p>
      <ProbabilityHelp />
      {spec !== null ? (
        <>
          <fieldset className="field pp-section" data-testid="prob-variables">
            <legend>Variables aleatorias</legend>
            {spec.variables.map((_, i) => (
              <VariableCard
                key={i}
                store={store}
                doc={doc}
                spec={spec}
                index={i}
                issues={issues}
                onRemove={(k) => {
                  applyCommands(store, 'Quitar la variable aleatoria', [probabilisticCommand(removeVariable(spec, k))]);
                  setFocusAdd(true);
                }}
              />
            ))}
            {sectionIssues(`${BASE}/variables`)}
            <div className="ep-actions">
              <button
                ref={addRef}
                type="button"
                data-path={`${BASE}/variables`}
                disabled={next === null}
                title={next === null ? 'Todos los campos que admiten variable ya tienen una' : 'Agregar una variable sobre el primer campo libre'}
                onClick={() => {
                  if (next === null) return;
                  applyCommands(store, 'Agregar una variable aleatoria', [probabilisticCommand(addVariable(spec, next))]);
                  setFocusPath(`${BASE}/variables/${spec.variables.length}/id`);
                }}
              >
                Agregar variable
              </button>
            </div>
          </fieldset>
          {spec.variables.length >= 2 || (spec.correlations?.length ?? 0) > 0 ? <CorrelationsSection store={store} spec={spec} issues={issues} /> : null}
          {/* E19d.9 (R-U-12): E-01 y E-03 son del bloque, no de las variables: van junto a Confiabilidad y Sensibilidad, donde se corrigen. */}
          {sectionIssues(BASE)}
          <ReliabilitySection store={store} doc={doc} spec={spec} issues={issues} />
          <SensitivitySection store={store} spec={spec} issues={issues} />
        </>
      ) : null}
    </PanelSection>
  );
}

