import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { DipDirection, JointModel, MaterialModel } from '../../engine/types';
import { STRENGTH_CURVE_MAX_POINTS, ANISOTROPY_MAX_POINTS, JOINTS_MAX, modelAdmitsAnisotropy, modelAdmitsJoints, modelAdmitsResidual } from '../state/validateLocal';
import { LabeledField } from './Fields';
import { describedByIds } from './fieldA11y';
import { PairTable } from './PairTable';
import { focusAfterRemove } from './removeFocus';
import { AnisotropyChart, BartonBandisChart, CurveChart } from './StrengthChart';
import {
  DIP_DIRECTION_OPTIONS,
  JOINT_MODEL_OPTIONS,
  addJoint,
  addJointBlockedReason,
  anisotropyBlockedReason,
  fieldLabel,
  jointErrorKey,
  jointFromFormOutcome,
  jointSummary,
  jointSummaryPending,
  removeJoint,
  setAnisotropyOn,
  setJointResidualOn,
  setResidualOn,
  type JointForm,
  type MaterialForm,
  type PairRow,
  type UnitLabels,
} from './forms';
import './m1.css';

// Bloques del panel de materiales de la v0.8 (M1, F8.11): la curva τ–σ′n, el gráfico de Barton-Bandis, la resistencia residual, la moduladora
// «Anisotropía por inclinación de la base» y las familias de juntas. Los usan la tarjeta de un material del modelo y el formulario de material
// nuevo. Cada campo tiene su `<label>`, su ayuda enlazada con `aria-describedby` y su `data-path` (el puntero JSON del dato).
//
// Los textos largos (qué es cada ley, sus límites) viven en la Ayuda y el glosario, que son de W-B (`onboarding/helpContent.ts`); aquí van solo
// las ayudas cortas de cada campo. Los `// W-B` marcan el término del glosario que amplía cada bloque.

export interface V08BlocksProps {
  form: MaterialForm;
  setForm: (form: MaterialForm) => void;
  /** Prefijo de los nombres accesibles: «Material roca» o «Nuevo material». */
  scope: string;
  units: UnitLabels;
  errors: Readonly<Record<string, string>>;
  /** Confirma el formulario (lo escribe en el modelo si es válido). Sin él (material nuevo), solo se edita el borrador. */
  commit?: (form: MaterialForm) => void;
  /** Índice del material en el modelo, para los `data-path`. */
  index?: number;
  onReset?: () => void;
  onFocus?: () => void;
  /**
   * Solo lectura (MB-E33.10.f, tarjeta del material protegido del muro): los mismos bloques con sus valores, sin casillas, listas ni botones de agregar o
   * quitar; los campos son `readOnly` y `noteId` (el texto que explica por qué) los describe. Un bloque que el material no tiene no se muestra.
   */
  readOnly?: boolean;
  noteId?: string;
}

/** Ayudas cortas de los campos de Barton-Bandis (F8.2), con la unidad de esfuerzo del modelo. */
export function bartonBandisHints(u: UnitLabels): { phi_r: string; jrc: string; jcs: string } {
  return {
    phi_r: 'Mayor que 0 y menor que 70. Es el ángulo de la superficie sin rugosidad, no el de pico',
    jrc: 'De 0 (lisa) a 20 (muy rugosa)',
    jcs:
      u.stress === 'psf'
        ? 'Resistencia a compresión de las paredes de la junta, en psf (no en ksi): 7 ksi son 1008000 psf'
        : 'Resistencia a compresión de las paredes de la junta, en kPa (no en MPa): 50 MPa son 50000 kPa',
  };
}

/** Qué multiplica el factor f en cada modelo que admite la moduladora (F8.4). */
export function anisotropyEffectText(model: MaterialModel): string {
  if (model === 'undrained') return 'En «No drenado (Su)», f multiplica Su después de aplicar el límite de Su.';
  if (model === 'shansep') return 'En SHANSEP, f multiplica Su.';
  return 'En Mohr-Coulomb, f multiplica la cohesión c y el ángulo de fricción φ en grados (no tan φ).';
}

export const ANISOTROPY_HELP =
  'El factor f multiplica la resistencia de cada dovela según la inclinación α de su base. α es positiva donde la base baja en el sentido del ' +
  'deslizamiento (el escarpe) y negativa donde sube, hacia el pie. Entre filas f se interpola linealmente y fuera de los extremos de la tabla es constante.';

/** E18a §3: una función traída de SLOPE/W debe revisar el signo de α y la regla (allí hay dos). */
export const ANISOTROPY_SLOPEW_NOTE =
  'Si trae la función de SLOPE/W, revise el signo de α: allí el ángulo de la base parece medirse en el marco del modelo y aquí se mide en el del ' +
  'deslizamiento, así que el signo puede ser el contrario. Aquí f multiplica c y φ (su «Anisotropic function»), no τ.';

export const JOINTS_HELP =
  `Hasta ${JOINTS_MAX} familias de discontinuidades sobre este material, que hace de roca. El buzamiento y su sentido se dan en la sección tal como ` +
  'se dibuja (el marco del modelo), no según el sentido del deslizamiento. En cada dovela gobierna la familia cuyo plano forma el menor ángulo con la base.';

export const RESIDUAL_HELP =
  'Se usa solo con el estado de resistencia «Residual» del panel «Análisis»; con «Pico» se guarda sin usarla. ' +
  'La cohesión y el ángulo residuales no pueden ser mayores que los de pico.';

export const CURVE_HELP = (stress: string): string =>
  `De 2 a ${STRENGTH_CURVE_MAX_POINTS} filas en ${stress}, con σ′n igual o mayor que 0 y estrictamente creciente y τ igual o mayor que 0. ` +
  'Entre filas τ se interpola linealmente; fuera de la tabla se prolonga el primer o el último tramo.';

/** Casilla con su etiqueta, el prefijo para lectores de pantalla y la ayuda enlazada. */
export function CheckField({ label, scope, checked, onChange, path, describedBy, disabled, title, onReset }: {
  label: string;
  scope: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  path?: string;
  describedBy?: string;
  disabled?: boolean;
  title?: string;
  onReset?: () => void;
}) {
  const id = useId();
  return (
    <div className="checkbox" title={title}>
      <input
        id={id}
        type="checkbox"
        data-path={path}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.checked)}
        onKeyDown={onReset ? (e) => { if (e.key === 'Escape') onReset(); } : undefined}
      />
      <label htmlFor={id}>
        <span className="visually-hidden">{scope}: </span>
        {label}
      </label>
    </div>
  );
}

/** Lista desplegable con etiqueta, ayuda y error enlazados, como `LabeledField`. */
function SelectField<V extends string>({ label, scope, value, options, onChange, hint, error, path, placeholder, onReset, onFocus, readOnly, noteId }: {
  label: string;
  scope: string;
  value: V | '';
  options: ReadonlyArray<{ value: V; label: string }>;
  onChange: (value: V) => void;
  hint?: string;
  error?: string;
  path?: string;
  /** Opción vacía inicial («Elija…») cuando el dato es obligatorio y no tiene valor por defecto. */
  placeholder?: string;
  onReset?: () => void;
  onFocus?: () => void;
  /** Solo lectura: se muestra como campo de texto con la opción elegida (una lista no puede ser `readOnly`). */
  readOnly?: boolean;
  noteId?: string;
}) {
  const base = useId();
  const hintId = `${base}-hint`;
  const errorId = `${base}-err`;
  if (readOnly) {
    return <LabeledField label={label} scope={scope} hint={hint} mode="text" readOnly noteId={noteId} path={path} value={options.find((o) => o.value === value)?.label ?? value} onChange={() => undefined} onFocus={onFocus} />;
  }
  return (
    <div className="field ep-field">
      <label htmlFor={base}>
        <span className="visually-hidden">{scope}: </span>
        {label}
      </label>
      {hint ? (
        <span id={hintId} className="muted small">
          {hint}
        </span>
      ) : null}
      <select
        id={base}
        data-path={path}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedByIds({ hintId, errorId }, { hint: Boolean(hint), error: Boolean(error) })}
        onChange={(e) => {
          if (e.target.value !== '') onChange(e.target.value as V);
        }}
        onFocus={onFocus}
        onKeyDown={onReset ? (e) => { if (e.key === 'Escape') onReset(); } : undefined}
      >
        {placeholder !== undefined && value === '' ? <option value="">{placeholder}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error ? (
        <span id={errorId} className="ep-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Grupo con título dentro de la tarjeta de un material. El título no es un `<legend>`: en la tarjeta (y en «Nuevo material») la única leyenda
 * es la suya («Material x»), y los recorridos e2e de las fases anteriores la usan para enumerar los materiales (`fieldset.ep-card legend`).
 * El grupo toma su nombre del título con `aria-labelledby`, que un lector de pantalla anuncia igual que una leyenda.
 */
export function Block({ legend, children, testId }: { legend: string; children: ReactNode; testId?: string }) {
  const titleId = useId();
  return (
    <fieldset className="ep-block" data-testid={testId} aria-labelledby={titleId}>
      <div id={titleId} className="ep-block-title">
        {legend}
      </div>
      {children}
    </fieldset>
  );
}

const CURVE_COLUMNS = (stress: string) =>
  [
    { header: `σ′n (${stress})`, name: 'σ′n' },
    { header: `τ (${stress})`, name: 'τ' },
  ] as const;

const ANISOTROPY_COLUMNS = [
  { header: 'α (°)', name: 'α' },
  { header: 'Factor f', name: 'f' },
] as const;

/** Una familia de juntas: resumen en una frase, geometría (buzamiento, sentido y ventana) y la ley con sus campos (F8.5). */
function JointCard({ joint, k, count, scope, units, errors, basePath, onChange, onStructure, onRemove, removeRef, onCommit, onReset, onFocus, readOnly = false, noteId }: {
  joint: JointForm;
  k: number;
  count: number;
  scope: string;
  units: UnitLabels;
  errors: Readonly<Record<string, string>>;
  basePath?: string;
  /** Borrador nuevo de la familia mientras se escribe. */
  onChange: (joint: JointForm) => void;
  /** Cambio que se confirma de una vez (listas, casillas, filas de la curva). */
  onStructure: (joint: JointForm) => void;
  onRemove: () => void;
  /** El botón «Quitar» de la familia, para llevar el foco al que ocupa su lugar (B-07). */
  removeRef?: (el: HTMLButtonElement | null) => void;
  onCommit: () => void;
  onReset?: () => void;
  onFocus?: () => void;
  readOnly?: boolean;
  noteId?: string;
}) {
  const titleId = useId();
  const summaryId = useId();
  const residualNoteId = useId();
  const jscope = `${scope}, familia ${k + 1}`;
  const parsed = jointFromFormOutcome(k, joint);
  const err = (name: string): string | undefined => errors[jointErrorKey(k, name)];
  const path = (suffix: string): string | undefined => (basePath ? `${basePath}/${k}/${suffix}` : undefined);
  const hints = bartonBandisHints(units);
  const text = (name: keyof JointForm & string, label: string, suffix: string, unit?: string, hint?: string) => (
    <LabeledField
      key={name}
      label={label}
      scope={jscope}
      unit={unit}
      hint={hint}
      value={joint[name] as string}
      path={path(suffix)}
      error={err(name)}
      readOnly={readOnly}
      noteId={noteId}
      onChange={(v) => onChange({ ...joint, [name]: v })}
      onCommit={onCommit}
      onReset={onReset}
      onFocus={onFocus}
    />
  );

  return (
    <fieldset className="ep-joint" aria-labelledby={titleId} aria-describedby={summaryId} data-testid={`joint-${k}`}>
      {/* Título del grupo, sin `<legend>` (ver `Block`). */}
      <div id={titleId} className="ep-block-title">
        Familia {k + 1} de {count} de juntas
      </div>
      {/* Resumen en una frase, que un lector de pantalla lee al entrar en el grupo (X42 §2.2). */}
      <p id={summaryId} className="ep-joint-summary" data-state={parsed.ok ? 'ok' : 'pending'} data-testid={`joint-summary-${k}`}>
        {parsed.ok ? jointSummary(parsed.value, k, units) : jointSummaryPending(k)}
      </p>
      <div className="ep-grid">
        {text('dip', 'Buzamiento', 'dip', '°', 'De 0 a 90, desde la horizontal, en la sección')}
        <SelectField<DipDirection>
          label="Buza hacia"
          scope={jscope}
          value={joint.dip_direction}
          options={DIP_DIRECTION_OPTIONS}
          placeholder="Elija el sentido…"
          hint="Hacia dónde baja la junta en la sección. Es obligatorio, también con 0° o 90°"
          error={err('dip_direction')}
          path={path('dip_direction')}
          readOnly={readOnly}
          noteId={noteId}
          onChange={(v) => onStructure({ ...joint, dip_direction: v })}
          onReset={onReset}
          onFocus={onFocus}
        />
        {text('a', 'Ángulo A', 'a', '°', 'Rige la junta si el ángulo entre la base de la dovela y la junta es de hasta A')}
        {text('b', 'Ángulo B', 'b', '°', 'Desde B rige la roca; entre A y B se interpola. Con A = B hay un escalón')}
        <SelectField<JointModel>
          label="Ley de la junta"
          scope={jscope}
          value={joint.model}
          options={JOINT_MODEL_OPTIONS}
          path={path('strength/model')}
          readOnly={readOnly}
          noteId={noteId}
          onChange={(v) => onStructure({ ...joint, model: v })}
          onReset={onReset}
          onFocus={onFocus}
        />
        {joint.model === 'mohr_coulomb' ? (
          <>
            {text('cohesion', fieldLabel('cohesion'), 'strength/cohesion', units.stress)}
            {text('friction_angle', fieldLabel('friction_angle'), 'strength/friction_angle', '°')}
            {readOnly && !joint.residualOn ? null : (
              <div className="ep-block">
                {readOnly ? null : (
                  <CheckField
                    label="Definir la resistencia residual de la junta"
                    scope={jscope}
                    checked={joint.residualOn}
                    path={path('strength/residual')}
                    describedBy={residualNoteId}
                    onChange={(on) => onStructure(setJointResidualOn(joint, on))}
                    onReset={onReset}
                  />
                )}
                <p id={residualNoteId} className="muted small ep-block-note">
                  {RESIDUAL_HELP}
                </p>
              </div>
            )}
            {joint.residualOn ? (
              <>
                {text('residual_cohesion', fieldLabel('residual_cohesion'), 'strength/residual/cohesion', units.stress)}
                {text('residual_friction_angle', fieldLabel('residual_friction_angle'), 'strength/residual/friction_angle', '°')}
              </>
            ) : null}
          </>
        ) : null}
        {joint.model === 'barton_bandis' ? (
          <>
            {text('phi_r', fieldLabel('phi_r'), 'strength/phi_r', '°', hints.phi_r)}
            {text('jrc', fieldLabel('jrc'), 'strength/jrc', undefined, hints.jrc)}
            {text('jcs', fieldLabel('jcs'), 'strength/jcs', units.stress, hints.jcs)}
            <div className="ep-block">
              <BartonBandisChart phiR={joint.phi_r} jrc={joint.jrc} jcs={joint.jcs} units={units} scope={jscope} />
            </div>
          </>
        ) : null}
        {joint.model === 'shear_normal' ? (
          <div className="ep-block">
            <p className="muted small ep-block-note">{CURVE_HELP(units.stress)}</p>
            <PairTable
              scope={jscope}
              caption="Curva τ–σ′n"
              columns={CURVE_COLUMNS(units.stress)}
              rows={joint.curveRows}
              errors={errors}
              prefix={jointErrorKey(k, 'curve')}
              basePath={path('strength/strength_curve')}
              max={STRENGTH_CURVE_MAX_POINTS}
              onRows={(curveRows: PairRow[]) => onChange({ ...joint, curveRows })}
              onStructure={(curveRows: PairRow[]) => onStructure({ ...joint, curveRows })}
              onCommit={onCommit}
              onReset={onReset}
              readOnly={readOnly}
              noteId={noteId}
            />
            <CurveChart rows={joint.curveRows} units={units} scope={jscope} />
          </div>
        ) : null}
      </div>
      {readOnly ? null : (
        <div className="ep-actions">
          {/* El nombre accesible contiene el texto visible (WCAG 2.5.3): quien dicta «Quitar la familia 2» activa este botón. */}
          <button type="button" ref={removeRef} aria-label={`${scope}: quitar la familia ${k + 1} de juntas`} onClick={onRemove}>
            Quitar la familia {k + 1}
          </button>
        </div>
      )}
    </fieldset>
  );
}

/**
 * Bloques de la v0.8 de un material, según su modelo: el gráfico de Barton-Bandis; la tabla y el gráfico de la curva τ–σ′n; la residual
 * (Mohr-Coulomb); la moduladora (Mohr-Coulomb, no drenado y SHANSEP) y las juntas (Mohr-Coulomb y Hoek-Brown). Un modelo que no admite un
 * bloque no lo muestra (F8.7); juntas y moduladora se excluyen entre sí y el control del otro bloque lo dice.
 */
export function MaterialV08Blocks({ form, setForm, scope, units, errors, commit, index, onReset, onFocus, readOnly = false, noteId }: V08BlocksProps) {
  const base = useId();
  const residualNoteId = `${base}-res`;
  const anisoNoteId = `${base}-ani`;
  const anisoBlockedId = `${base}-anb`;
  const jointsBlockedId = `${base}-jb`;
  const model: MaterialModel = form.model ?? 'mohr_coulomb';
  const basePath = index !== undefined ? `/materials/${index}` : undefined;
  const update = (next: MaterialForm): void => {
    setForm(next);
    commit?.(next);
  };
  const commitNow = (): void => commit?.(form);
  const joints = form.joints ?? [];
  const setJoint = (k: number, joint: JointForm): MaterialForm => ({ ...form, joints: joints.map((j, i) => (i === k ? joint : j)) });
  const anisoBlocked = anisotropyBlockedReason(form);
  const jointsBlocked = addJointBlockedReason(form);
  const anisoOn = form.anisotropyOn === true;
  const residualOn = form.residualOn === true;
  // B-07: al quitar una familia, el foco va a la que ocupó su lugar, si no hay a la anterior, y si no queda ninguna, al botón de agregar.
  const pendingRemove = useRef<number | null>(null);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const addJointButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const removed = pendingRemove.current;
    if (removed === null) return;
    pendingRemove.current = null;
    const target = focusAfterRemove(joints.length, removed);
    if (target.kind === 'item') removeButtons.current[target.index]?.focus();
    else addJointButton.current?.focus();
  });

  return (
    <>
      {model === 'barton_bandis' ? (
        // W-B: glosario «barton-bandis» (la ley, el tope de 70°, la tracción y el estado «Residual»).
        <div className="ep-block">
          <BartonBandisChart phiR={form.phi_r ?? ''} jrc={form.jrc ?? ''} jcs={form.jcs ?? ''} units={units} scope={scope} />
        </div>
      ) : null}

      {model === 'shear_normal' ? (
        // W-B: glosario «shear-normal-curve» (interpolación, prolongación, tangente y secante, notas del cálculo).
        <Block legend={`Curva τ–σ′n (${units.stress})`} testId="curve-block">
          <p className="muted small ep-block-note">{CURVE_HELP(units.stress)}</p>
          <PairTable
            scope={scope}
            caption="Curva τ–σ′n"
            columns={CURVE_COLUMNS(units.stress)}
            rows={form.curveRows ?? []}
            errors={errors}
            prefix="curve"
            basePath={basePath ? `${basePath}/strength_curve` : undefined}
            max={STRENGTH_CURVE_MAX_POINTS}
            onRows={(curveRows) => setForm({ ...form, curveRows })}
            onStructure={(curveRows) => update({ ...form, curveRows })}
            onCommit={commitNow}
            onReset={onReset}
            readOnly={readOnly}
            noteId={noteId}
          />
          <CurveChart rows={form.curveRows ?? []} units={units} scope={scope} />
        </Block>
      ) : null}

      {modelAdmitsResidual(model) && (!readOnly || residualOn) ? (
        // W-B: glosario «residual-strength» (qué cambia con el estado «Residual» y qué materiales conservan su resistencia).
        <Block legend="Resistencia residual" testId="residual-block">
          {readOnly ? null : (
            <CheckField
              label="Definir la resistencia residual"
              scope={scope}
              checked={residualOn}
              path={basePath ? `${basePath}/residual` : undefined}
              describedBy={residualNoteId}
              onChange={(on) => update(setResidualOn(form, on))}
              onReset={onReset}
            />
          )}
          <p id={residualNoteId} className="muted small ep-block-note">
            {RESIDUAL_HELP}
          </p>
          {residualOn ? (
            <div className="ep-grid">
              <LabeledField
                label={fieldLabel('residual_cohesion')}
                scope={scope}
                unit={units.stress}
                value={form.residual_cohesion ?? ''}
                path={basePath ? `${basePath}/residual/cohesion` : undefined}
                error={errors.residual_cohesion}
                readOnly={readOnly}
                noteId={noteId}
                onChange={(v) => setForm({ ...form, residual_cohesion: v })}
                onCommit={commitNow}
                onReset={onReset}
                onFocus={onFocus}
              />
              <LabeledField
                label={fieldLabel('residual_friction_angle')}
                scope={scope}
                unit="°"
                value={form.residual_friction_angle ?? ''}
                path={basePath ? `${basePath}/residual/friction_angle` : undefined}
                error={errors.residual_friction_angle}
                readOnly={readOnly}
                noteId={noteId}
                onChange={(v) => setForm({ ...form, residual_friction_angle: v })}
                onCommit={commitNow}
                onReset={onReset}
                onFocus={onFocus}
              />
            </div>
          ) : null}
        </Block>
      ) : null}

      {modelAdmitsAnisotropy(model) && (!readOnly || anisoOn) ? (
        // W-B: glosario «anisotropy-modulator» (el signo de α, el efecto en cada modelo y la advertencia de SLOPE/W).
        <Block legend="Anisotropía por inclinación de la base" testId="anisotropy-block">
          {readOnly ? null : (
            <CheckField
              label="Modular la resistencia según la inclinación de la base"
              scope={scope}
              checked={anisoOn}
              disabled={anisoBlocked !== null && !anisoOn}
              path={basePath ? `${basePath}/anisotropy` : undefined}
              describedBy={anisoBlocked !== null && !anisoOn ? `${anisoNoteId} ${anisoBlockedId}` : anisoNoteId}
              onChange={(on) => update(setAnisotropyOn(form, on))}
              onReset={onReset}
            />
          )}
          <p id={anisoNoteId} className="muted small ep-block-note">
            {ANISOTROPY_HELP} {anisotropyEffectText(model)}
          </p>
          {anisoBlocked !== null && !anisoOn && !readOnly ? (
            <p id={anisoBlockedId} className="ep-note small" data-testid="anisotropy-blocked">
              {anisoBlocked}.
            </p>
          ) : null}
          {anisoOn ? (
            <>
              <PairTable
                scope={scope}
                caption="Anisotropía por inclinación de la base"
                columns={ANISOTROPY_COLUMNS}
                rows={form.anisotropyRows ?? []}
                errors={errors}
                prefix="aniso"
                basePath={basePath ? `${basePath}/anisotropy` : undefined}
                max={ANISOTROPY_MAX_POINTS}
                maxX={90}
                onRows={(anisotropyRows) => setForm({ ...form, anisotropyRows })}
                onStructure={(anisotropyRows) => update({ ...form, anisotropyRows })}
                onCommit={commitNow}
                onReset={onReset}
                readOnly={readOnly}
                noteId={noteId}
              />
              <p className="muted small ep-block-note">
                De 2 a {ANISOTROPY_MAX_POINTS} filas, con α entre −90° y 90° estrictamente creciente y f igual o mayor que 0. Con f = 1 la resistencia no cambia.
              </p>
              <AnisotropyChart rows={form.anisotropyRows ?? []} scope={scope} />
              <p className="muted small ep-block-note" data-testid="anisotropy-slopew-note">
                {ANISOTROPY_SLOPEW_NOTE}
              </p>
            </>
          ) : null}
        </Block>
      ) : null}

      {modelAdmitsJoints(model) && (!readOnly || joints.length > 0) ? (
        // W-B: glosario «joints» (las dos convenciones de ángulo, cómo gobierna una familia y los límites).
        <Block legend="Juntas" testId="joints-block">
          <p className="muted small ep-block-note">{JOINTS_HELP}</p>
          {joints.map((joint, k) => (
            <JointCard
              key={k}
              joint={joint}
              k={k}
              count={joints.length}
              scope={scope}
              units={units}
              errors={errors}
              basePath={basePath ? `${basePath}/joints` : undefined}
              onChange={(j) => setForm(setJoint(k, j))}
              onStructure={(j) => update(setJoint(k, j))}
              onRemove={() => {
                pendingRemove.current = k;
                update(removeJoint(form, k));
              }}
              removeRef={(el) => {
                removeButtons.current[k] = el;
              }}
              onCommit={commitNow}
              onReset={onReset}
              onFocus={onFocus}
              readOnly={readOnly}
              noteId={noteId}
            />
          ))}
          {readOnly ? null : (
          <div className="ep-actions">
            {/* `data-path` de la lista: Diagnósticos trae aquí el foco cuando el material no tiene familias (E18h §2). */}
            <button
              type="button"
              ref={addJointButton}
              data-path={basePath ? `${basePath}/joints` : undefined}
              disabled={jointsBlocked !== null}
              title={jointsBlocked ?? 'Agregar una familia de juntas'}
              aria-describedby={jointsBlocked !== null ? jointsBlockedId : undefined}
              aria-label={`${scope}: agregar una familia de juntas`}
              onClick={() => update(addJoint(form))}
            >
              Agregar una familia de juntas
            </button>
          </div>
          )}
          {jointsBlocked !== null && !readOnly ? (
            <p id={jointsBlockedId} className="ep-note small" data-testid="joints-blocked">
              {jointsBlocked}.
            </p>
          ) : null}
          {errors.joints ? <p className="ep-error">{errors.joints}</p> : null}
        </Block>
      ) : null}
    </>
  );
}
