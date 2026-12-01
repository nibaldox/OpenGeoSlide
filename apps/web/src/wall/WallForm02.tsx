// Formulario de los tres tipos de la versión 0.2 (MB-WD, contrato P2.5): muro en voladizo, empuje sísmico y tablestaca en
// voladizo. Pinta; la lógica (rutas, modos, omisiones, validación) vive en form02.ts. Las piezas de campo se comparten con
// la Parte 1 (formFields.tsx). Los cambios de modo reescriben varias rutas a la vez: salen por `onReplace(documento)`.

import { Sub } from './labels';
import { plainSub } from './plainSub';
import { useEffect, useState } from 'react';
import { NumberField, Section, SelectField, TextField, fieldId, useDraftReport, type FormContext } from './formFields';
import {
  coulombCohesionOf,
  effectiveSheet,
  frictionModeOf,
  hasSeismic,
  khGridValues,
  khListText,
  khModeOf,
  kvOf,
  methodOn,
  parseKhList,
  passiveDepthOf,
  setFrictionMode,
  setKhMode,
  setMethod,
  setPassiveMode,
  setSeismicOn,
  setTheory,
  setWaterMode,
  theoryOn,
  waterModeOf,
  type FrictionMode,
  type Kind02,
  type KhMode,
  type PassiveMode,
  type WaterMode,
} from './form02';
import { getAt, setAt, type Doc, type Issue } from './form';
import { NO_VALUE } from './format';
import { stepOfPath } from './state/steps';
import { fieldLabelOf, subsectionTitle } from './fieldLabels';
import type { WallSeismicMethod, WallTheory } from './types';


/** Formulario de un paso: `step` es el id de `wallSteps(kind)`; solo se pintan sus campos. */
export interface WallForm02Props {
  ctx: FormContext;
  /** Reemplaza el documento entero (los cambios de modo tocan varias rutas). */
  onReplace: (next: Doc) => void;
  kind: Kind02;
  step: string;
}

interface StepFormProps {
  ctx: FormContext;
  onReplace: (next: Doc) => void;
  step: string;
}

const isObj = (x: unknown): x is Doc => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const fmt = (x: number, decimals: number): string => x.toFixed(decimals).replace('.', ',');

/** Un checkbox con su etiqueta y una nota opcional. */
function CheckField({ id, label, checked, onChange, hint }: { id: string; label: string; checked: boolean; onChange: (on: boolean) => void; hint?: string }) {
  return (
    <div className="wall-field wall-check-field wall-span">
      <label className="wall-check" htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <Sub text={label} />
      </label>
      {hint ? <p className="wall-meta">
        <Sub text={hint} />
      </p> : null}
    </div>
  );
}

/** Mensajes del motor de un conjunto de rutas (o de un prefijo de ruta), bajo un control. */
function IssueList({ issues, paths }: { issues: Issue[]; paths: readonly string[] }) {
  const mine = issues.filter((i) => paths.includes(i.path));
  if (mine.length === 0) return null;
  return (
    <>
      {mine.map((issue, i) => (
        <p key={i} className="wall-issue" role="alert">
          <Sub text={issue.message} />
        </p>
      ))}
    </>
  );
}

// ── Documento y muro ────────────────────────────────────────────────────────────────────────────────────────

function DocumentSection({ ctx, kind }: { ctx: FormContext; kind: Kind02 }) {
  return (
    <Section id="wf2-sec-documento" title="Documento" note="Unidades SI: m, kN/m³, kPa y grados.">
      <TextField ctx={ctx} path="meta.id" label={fieldLabelOf(kind, 'meta.id')} required hint="Sin espacios ni acentos: sale en el nombre del archivo." />
      <TextField ctx={ctx} path="meta.title" label={fieldLabelOf(kind, 'meta.title')} required />
    </Section>
  );
}

// ── Muro en voladizo ────────────────────────────────────────────────────────────────────────────────────────

function RetainingWallSection({ ctx, onReplace }: { ctx: FormContext; onReplace: (next: Doc) => void }) {
  const key = getAt(ctx.doc, 'wall.key');
  const hasKey = isObj(key);
  const toe = getAt(ctx.doc, 'wall.base.toe');
  const stem = getAt(ctx.doc, 'wall.stem.thickness');
  const heel = getAt(ctx.doc, 'wall.base.heel');
  const base = isNum(toe) && isNum(stem) && isNum(heel) ? toe + stem + heel : null;
  return (
    <Section id="wf2-sec-muro" title="Muro" note="Puntera, vástago y talón: B = puntera + vástago + talón.">
      <NumberField ctx={ctx} path="wall.unit_weight" label={fieldLabelOf('cantilever_retaining', 'wall.unit_weight')} unit="kN/m³" required />
      <NumberField ctx={ctx} path="wall.stem.height" label={fieldLabelOf('cantilever_retaining', 'wall.stem.height')} unit="m" required />
      <NumberField ctx={ctx} path="wall.stem.thickness" label={fieldLabelOf('cantilever_retaining', 'wall.stem.thickness')} unit="m" required />
      <NumberField ctx={ctx} path="wall.base.thickness" label={fieldLabelOf('cantilever_retaining', 'wall.base.thickness')} unit="m" required />
      <NumberField ctx={ctx} path="wall.base.toe" label={fieldLabelOf('cantilever_retaining', 'wall.base.toe')} unit="m" required hint="0 o más." />
      <NumberField ctx={ctx} path="wall.base.heel" label={fieldLabelOf('cantilever_retaining', 'wall.base.heel')} unit="m" required hint="0 o más." />
      <p className="wall-meta wall-span">
        {base === null ? `B: ${NO_VALUE}` : `B = ${fmt(base, 2)} m`}
      </p>
      <CheckField
        id={fieldId('wall.key.enabled')}
        label="Llave bajo la losa"
        checked={hasKey}
        onChange={(on) => onReplace(setAt(ctx.doc, 'wall.key', on ? {} : undefined))}
        hint="Sin llave, el pasivo se mide hasta la base de la losa (o hasta el número que indique)."
      />
      {hasKey ? (
        <>
          <NumberField ctx={ctx} path="wall.key.depth" label={fieldLabelOf('cantilever_retaining', 'wall.key.depth')} unit="m" required />
          <NumberField ctx={ctx} path="wall.key.width" label={fieldLabelOf('cantilever_retaining', 'wall.key.width')} unit="m" required />
          <NumberField ctx={ctx} path="wall.key.offset" label={fieldLabelOf('cantilever_retaining', 'wall.key.offset')} unit="m" required hint="offset + ancho ≤ B." />
        </>
      ) : null}
    </Section>
  );
}

// ── Terreno (común) ─────────────────────────────────────────────────────────────────────────────────────────

function BackfillFields({ ctx, kind, base, title, cohesionHint }: { ctx: FormContext; kind: Kind02; base: string; title: string; cohesionHint: string }) {
  return (
    <>
      <p className="wall-subhead">{title}</p>
      <NumberField ctx={ctx} path={`${base}.unit_weight`} label={fieldLabelOf(kind, `${base}.unit_weight`)} unit="kN/m³" required />
      <NumberField ctx={ctx} path={`${base}.friction_angle`} label={fieldLabelOf(kind, `${base}.friction_angle`)} unit="°" required />
      <NumberField ctx={ctx} path={`${base}.cohesion`} label={fieldLabelOf(kind, `${base}.cohesion`)} unit="kPa" hint={cohesionHint} required />
    </>
  );
}

// ── Roce de las interfaces (D15) ────────────────────────────────────────────────────────────────────────────

const FRICTION_LABELS = {
  wall: { title: 'Roce muro–relleno δ_a', symbol: 'δ_a', phi: 'φ′₁ (relleno)' },
  base: { title: 'Roce base–cimentación δ_b', symbol: 'δ_b', phi: 'φ′₂ (cimentación)' },
} as const;

/** Un par de roce: un conmutador (razón o ángulo) y un solo campo. Nunca quedan las dos claves (D15). */
function FrictionPair({ ctx, onReplace, pair }: { ctx: FormContext; onReplace: (next: Doc) => void; pair: 'wall' | 'base' }) {
  const mode = frictionModeOf(ctx.doc, pair);
  const labels = FRICTION_LABELS[pair];
  const ratioKey = `${pair}_friction_ratio`;
  const angleKey = `${pair}_friction`;
  const path = `interface.${mode === 'ratio' ? ratioKey : angleKey}`;
  const selectId = fieldId(`interface.${pair}.mode`);
  return (
    <>
      <div className="wall-field">
        <label htmlFor={selectId}>
          <Sub text={`${labels.title}: se expresa como`} />
        </label>
        <select
          id={selectId}
          className="wall-input"
          value={mode}
          onChange={(e) => onReplace(setFrictionMode(ctx.doc, pair, e.target.value as FrictionMode))}
        >
          <option value="ratio">{plainSub(`Razón ${labels.symbol}/φ′ (de 0 a 1)`)}</option>
          <option value="angle">{plainSub(`Ángulo ${labels.symbol} (°)`)}</option>
        </select>
        {ctx.issues
          .filter((i) => i.path === 'interface' && i.message.includes(ratioKey))
          .map((i, k) => (
            <p key={k} className="wall-issue" role="alert">
              <Sub text={i.message} />
            </p>
          ))}
      </div>
      <NumberField
        key={path}
        ctx={ctx}
        path={path}
        label={fieldLabelOf('cantilever_retaining', path)}
        unit={mode === 'ratio' ? undefined : '°'}
        hint={mode === 'ratio' ? `Se multiplica por ${labels.phi} para dar el ángulo.` : `Entre 0 y ${labels.phi}.`}
        required
      />
    </>
  );
}

// ── Estabilidad ─────────────────────────────────────────────────────────────────────────────────────────────

const PASSIVE_OPTIONS: { value: PassiveMode; label: string }[] = [
  { value: 'to_key_bottom', label: 'Hasta la base de la llave (o de la losa si no hay llave)' },
  { value: 'to_base_bottom', label: 'Hasta la base de la losa' },
  { value: 'meters', label: 'Un número de metros' },
];

/** Pasivo del muro (paso «Interfaz y pasivo»): profundidad D_p y reducción ρ. */
function PassiveSection({ ctx, onReplace }: { ctx: FormContext; onReplace: (next: Doc) => void }) {
  const passive = passiveDepthOf(ctx.doc);
  return (
    <Section id="wf2-sec-pasivo" title="Empuje pasivo" note="Profundidad del pasivo y su reducción; el pasivo de Coulomb con cohesión está en «Teorías».">
      <div className="wall-field">
        <label htmlFor={fieldId('stability.passive.depth.mode')}>
          <Sub text="Profundidad del pasivo D_p" />
        </label>
        <select
          id={fieldId('stability.passive.depth.mode')}
          className="wall-input"
          value={passive.mode}
          onChange={(e) => onReplace(setPassiveMode(ctx.doc, e.target.value as PassiveMode))}
        >
          {PASSIVE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <p className="wall-meta">
          {passive.isDefault
            ? 'Sin escribir: por omisión, la base de la llave. '
            : ''}
          Profundidad efectiva: {passive.value === undefined ? 'obligatorio' : `${fmt(passive.value, 2)} m`}.
        </p>
      </div>
      {passive.mode === 'meters' ? (
        <NumberField ctx={ctx} path="stability.passive.depth" label="Profundidad del pasivo" unit="m" required />
      ) : null}
      <NumberField
        ctx={ctx}
        path="stability.passive.reduction"
        label="Reducción del pasivo ρ"
        hint="Entre 0 (sin el pasivo) y 1; por omisión 1. Multiplica solo el pasivo del deslizamiento."
      />
    </Section>
  );
}

/** Teorías de empuje y pasivo de Coulomb con cohesión (paso «Teorías»). */
function TheoriesSection({ ctx, onReplace }: { ctx: FormContext; onReplace: (next: Doc) => void }) {
  const coulomb = theoryOn(ctx.doc, 'coulomb');
  const theories: { id: WallTheory; label: string }[] = [
    { id: 'rankine', label: 'Rankine (K_A y K_P sin roce en la interfaz)' },
    { id: 'coulomb', label: 'Coulomb (con el roce de la interfaz)' },
  ];
  return (
    <Section id="wf2-sec-teorias" title="Teorías" note="Una o dos teorías distintas. El informe trae los casos de cada una.">
      <fieldset className="wall-span wall-fieldset">
        <legend>{fieldLabelOf('cantilever_retaining', 'stability.theories')}</legend>
        {theories.map((t) => (
          <CheckField
            key={t.id}
            id={fieldId(`stability.theories.${t.id}`)}
            label={t.label}
            checked={theoryOn(ctx.doc, t.id)}
            onChange={(on) => onReplace(setTheory(ctx.doc, t.id, on))}
          />
        ))}
        <IssueList issues={ctx.issues} paths={['stability.theories']} />
      </fieldset>
      {coulomb ? (
        <SelectField
          ctx={ctx}
          path="stability.passive.coulomb_cohesion"
          label="Pasivo de Coulomb con cohesión"
          fallback={coulombCohesionOf(ctx.doc)}
          hint="Estados correspondientes (por omisión) o cuña sin adhesión. El informe trae los dos casos."
          options={[
            { value: 'corresponding_states', label: 'Estados correspondientes' },
            { value: 'wedge_without_adhesion', label: 'Cuña sin adhesión' },
          ]}
        />
      ) : null}
    </Section>
  );
}


// ── Sismo (común a los tres tipos; opcional en el muro) ─────────────────────────────────────────────────────

const METHOD_LABELS: { id: WallSeismicMethod; label: string }[] = [
  { id: 'mononobe_okabe', label: 'Mononobe-Okabe (EM-4 y EM-5; ΔP_AE y su componente horizontal)' },
  { id: 'seed_whitman', label: 'Seed y Whitman (EM-6; ΔP_AE ≈ ¾·k_h·½γH²)' },
];

/** Lista de k_h: el texto se escribe con «;» y coma decimal; solo una lista válida llega al documento. */
function KhList({ ctx, kind }: { ctx: FormContext; kind: Kind02 }) {
  const value = getAt(ctx.doc, 'seismic.kh');
  const serialized = JSON.stringify(value);
  const [draft, setDraft] = useState(khListText(value));
  useEffect(() => {
    // Solo cuando el documento cambia (`serialized`): el borrador se conserva mientras se escribe.
    setDraft((current) => (JSON.stringify(parseKhList(current)) === serialized ? current : khListText(value)));
  }, [serialized]);
  const id = fieldId('seismic.kh.list');
  const invalid = draft.trim() !== '' && parseKhList(draft) === null;
  useDraftReport(ctx, 'seismic.kh.list', 'Valores de k_h', invalid ? draft : null);
  return (
    <div className="wall-field wall-span">
      <label htmlFor={id}>
        <Sub text={fieldLabelOf(kind, 'seismic.kh.list')} />
      </label>
      <input
        id={id}
        className="wall-input wall-input-num"
        type="text"
        spellCheck={false}
        autoComplete="off"
        value={draft}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          const parsed = parseKhList(text);
          if (parsed) ctx.onSet('seismic.kh', parsed);
        }}
      />
      <p className="wall-meta">Ejemplo: 0; 0,1; 0,2. Cada valor es un número ≥ 0.</p>
      {invalid ? (
        <p className="wall-issue" role="alert">
          Escriba números ≥ 0 separados por «;», con coma decimal.
        </p>
      ) : null}
    </div>
  );
}

export function SeismicFields({ ctx, kind, onReplace }: { ctx: FormContext; kind: Kind02; onReplace: (next: Doc) => void }) {
  const mode: KhMode = khModeOf(ctx.doc);
  const from = getAt(ctx.doc, 'seismic.kh.from');
  const to = getAt(ctx.doc, 'seismic.kh.to');
  const step = getAt(ctx.doc, 'seismic.kh.step');
  const count = mode === 'grid' && isNum(from) && isNum(to) && isNum(step) ? khGridValues(from, to, step)?.length : undefined;
  return (
    <>
      <div className="wall-field wall-span">
        <label htmlFor={fieldId('seismic.kh.mode')}>
          <Sub text="Barrido de k_h" />
        </label>
        <select id={fieldId('seismic.kh.mode')} className="wall-input" value={mode} onChange={(e) => onReplace(setKhMode(ctx.doc, e.target.value as KhMode))}>
          <option value="grid">Grilla: desde, hasta y paso</option>
          <option value="list">Lista de valores</option>
        </select>
        <IssueList issues={ctx.issues} paths={['seismic.kh']} />
      </div>
      {mode === 'grid' ? (
        <>
          <NumberField ctx={ctx} path="seismic.kh.from" label={fieldLabelOf(kind, 'seismic.kh.from')} required />
          <NumberField ctx={ctx} path="seismic.kh.to" label={fieldLabelOf(kind, 'seismic.kh.to')} required hint={count !== undefined ? `${count} valores.` : undefined} />
          <NumberField ctx={ctx} path="seismic.kh.step" label={fieldLabelOf(kind, 'seismic.kh.step')} required />
        </>
      ) : (
        <KhList ctx={ctx} kind={kind} />
      )}
      <NumberField
        ctx={ctx}
        path="seismic.kv"
        label="Coeficiente vertical k_v"
        hint={`Positivo hacia arriba (reduce el peso efectivo); en el editor de taludes, k_v positivo es hacia abajo. Por omisión 0; entre −1 y 1, sin incluirlos. Efectivo: ${fmt(kvOf(ctx.doc), 3)}.`}
      />
      <fieldset className="wall-span wall-fieldset">
        <legend>Métodos del barrido</legend>
        {METHOD_LABELS.map((m) => (
          <CheckField
            key={m.id}
            id={fieldId(`seismic.methods.${m.id}`)}
            label={m.label}
            checked={methodOn(ctx.doc, m.id)}
            onChange={(on) => onReplace(setMethod(ctx.doc, m.id, on))}
          />
        ))}
        <IssueList issues={ctx.issues} paths={['seismic.methods']} />
      </fieldset>
    </>
  );
}

function SeismicSection({ ctx, kind, onReplace, optional }: { ctx: FormContext; kind: Kind02; onReplace: (next: Doc) => void; optional: boolean }) {
  return (
    <Section
      id="wf2-sec-sismo"
      title="Sismo"
      note={optional ? 'Opcional: sin esta sección, el muro no tiene barrido sísmico.' : 'Barrido de Mononobe-Okabe y de Seed y Whitman.'}
    >
      {optional ? (
        <CheckField
          id={fieldId('seismic.enabled')}
          label="Barrido sísmico"
          checked={hasSeismic(ctx.doc)}
          onChange={(on) => onReplace(setSeismicOn(ctx.doc, on))}
        />
      ) : null}
      {optional && !hasSeismic(ctx.doc) ? null : <SeismicFields ctx={ctx} kind={kind} onReplace={onReplace} />}
    </Section>
  );
}

export function RetainingForm({ ctx, onReplace, step }: StepFormProps) {
  return (
    <>
      {step === 'geometria' ? (
        <>
          <DocumentSection ctx={ctx} kind="cantilever_retaining" />
          <RetainingWallSection ctx={ctx} onReplace={onReplace} />
        </>
      ) : null}
      {step === 'relleno' ? (
        <Section id="wf2-sec-terreno" title="Terreno">
          <BackfillFields ctx={ctx} kind="cantilever_retaining" base="ground.backfill" title={subsectionTitle('cantilever_retaining', 'ground.backfill')} cohesionHint="Solo arena sin cohesión (0)." />
          <BackfillFields
            ctx={ctx}
            kind="cantilever_retaining"
            base="ground.foundation"
            title={subsectionTitle('cantilever_retaining', 'ground.foundation')}
            cohesionHint="0 o más (c′₂ entra en la adhesión y en el pasivo)."
          />
          <NumberField ctx={ctx} path="ground.front_cover" label={fieldLabelOf('cantilever_retaining', 'ground.front_cover')} unit="m" required hint="0 o más. Con llave, el pasivo llega bajo la llave." />
        </Section>
      ) : null}
      {step === 'agua' ? (
        <Section id="wf2-sec-agua" title="Sobrecarga y agua">
          <NumberField ctx={ctx} path="ground.surcharge" label="Sobrecarga uniforme q" unit="kPa" hint="Por omisión 0. No pesa sobre el talón (D14)." />
          <SelectField
            ctx={ctx}
            path="ground.water"
            label="Nivel freático"
            options={[{ value: 'none', label: 'Sin nivel freático' }]}
            fallback="none"
            hint="En la versión 0.2 solo se admite «none» para este tipo."
          />
        </Section>
      ) : null}
      {step === 'interfaz' ? (
        <>
          <Section id="wf2-sec-interfaces" title="Interfaces">
            <FrictionPair ctx={ctx} onReplace={onReplace} pair="wall" />
            <FrictionPair ctx={ctx} onReplace={onReplace} pair="base" />
            <NumberField ctx={ctx} path="interface.base_adhesion" label="Adhesión en la base c_a" unit="kPa" hint="Por omisión 0. Es adhesión, no cohesión del pasivo." />
          </Section>
          <PassiveSection ctx={ctx} onReplace={onReplace} />
        </>
      ) : null}
      {step === 'sismo' ? <SeismicSection ctx={ctx} kind="cantilever_retaining" onReplace={onReplace} optional /> : null}
      {step === 'teorias' ? <TheoriesSection ctx={ctx} onReplace={onReplace} /> : null}
    </>
  );
}

export function EarthThrustForm({ ctx, onReplace, step }: StepFormProps) {
  return (
    <>
      {step === 'muro' ? (
        <>
          <DocumentSection ctx={ctx} kind="earth_thrust" />
          <Section id="wf2-sec-muro" title="Muro" note="Muro vertical con relleno horizontal: el empuje sísmico sobre él.">
            <NumberField ctx={ctx} path="wall.height" label={fieldLabelOf('earth_thrust', 'wall.height')} unit="m" required />
          </Section>
        </>
      ) : null}
      {step === 'terreno' ? (
        <Section id="wf2-sec-terreno" title="Terreno">
          <BackfillFields ctx={ctx} kind="earth_thrust" base="ground.backfill" title={subsectionTitle('earth_thrust', 'ground.backfill')} cohesionHint="Solo arena sin cohesión (0)." />
          <p className="wall-meta wall-span">Sin nivel freático: en la versión 0.2 este tipo solo admite «none».</p>
        </Section>
      ) : null}
      {step === 'interfaz' ? (
        <Section id="wf2-sec-interfaces" title="Interfaz">
          <NumberField ctx={ctx} path="interface.wall_friction" label={fieldLabelOf('earth_thrust', 'interface.wall_friction')} unit="°" required hint="Entre 0 y φ′ del relleno." />
        </Section>
      ) : null}
      {step === 'sismo' ? <SeismicSection ctx={ctx} kind="earth_thrust" onReplace={onReplace} optional={false} /> : null}
    </>
  );
}


// ── Tablestaca en voladizo ──────────────────────────────────────────────────────────────────────────────────

const WATER_OPTIONS: { value: WaterMode; label: string }[] = [
  { value: 'none', label: 'Sin agua' },
  { value: 'level', label: 'Con nivel freático, entre el coronamiento y la excavación' },
];

export function SheetPileForm({ ctx, onReplace, step }: StepFormProps) {
  const water = waterModeOf(ctx.doc);
  const eff = effectiveSheet(ctx.doc);
  return (
    <>
      {step === 'muro' ? (
        <>
          <DocumentSection ctx={ctx} kind="cantilever_sheet_pile" />
          <Section id="wf2-sec-muro" title="Muro" note="Tablestaca en voladizo: la altura retenida sobre la excavación.">
            <NumberField ctx={ctx} path="wall.retained_height" label={fieldLabelOf('cantilever_sheet_pile', 'wall.retained_height')} unit="m" required />
          </Section>
        </>
      ) : null}
      {step === 'suelo' ? (
        <Section id="wf2-sec-suelo" title="Suelo" note="Arena homogénea sin cohesión, Rankine (TV-1).">
          <NumberField ctx={ctx} path="ground.soil.unit_weight" label={fieldLabelOf('cantilever_sheet_pile', 'ground.soil.unit_weight')} unit="kN/m³" required />
          <NumberField
            ctx={ctx}
            path="ground.soil.unit_weight_sat"
            label={fieldLabelOf('cantilever_sheet_pile', 'ground.soil.unit_weight_sat')}
            unit="kN/m³"
            required={water === 'level'}
            hint={water === 'level' ? 'Obligatorio con agua; γ′ = γ_sat − γ_w.' : 'Solo se usa con agua.'}
          />
          <NumberField ctx={ctx} path="ground.soil.friction_angle" label={fieldLabelOf('cantilever_sheet_pile', 'ground.soil.friction_angle')} unit="°" required />
          <NumberField ctx={ctx} path="ground.soil.cohesion" label={fieldLabelOf('cantilever_sheet_pile', 'ground.soil.cohesion')} unit="kPa" required hint="Solo arena sin cohesión (0)." />
        </Section>
      ) : null}
      {step === 'agua' ? (
        <Section id="wf2-sec-agua" title="Agua">
          <div className="wall-field wall-span">
            <label htmlFor={fieldId('ground.water.mode')}>Nivel freático</label>
            <select id={fieldId('ground.water.mode')} className="wall-input" value={water} onChange={(e) => onReplace(setWaterMode(ctx.doc, e.target.value as WaterMode))}>
              {WATER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <IssueList issues={ctx.issues} paths={['ground.water']} />
          </div>
          {water === 'level' ? (
            <>
              <NumberField ctx={ctx} path="ground.water.depth" label={fieldLabelOf('cantilever_sheet_pile', 'ground.water.depth')} unit="m" required hint="Entre 0 y H." />
              <NumberField
                ctx={ctx}
                path="ground.water.unit_weight"
                label="Peso unitario del agua γ_w"
                unit="kN/m³"
                hint={eff.waterUnitIsDefault ? `Sin escribir: por omisión ${fmt(eff.waterUnitWeight, 2)} kN/m³.` : undefined}
              />
            </>
          ) : null}
        </Section>
      ) : null}
      {step === 'diseno' ? (
        <Section id="wf2-sec-diseno" title="Diseño">
          <div className="wall-field">
            <label htmlFor={fieldId('design.theory')}>Teoría de empuje</label>
            <select id={fieldId('design.theory')} className="wall-input" value="rankine" disabled>
              <option value="rankine">Rankine (TV-1)</option>
            </select>
            <p className="wall-meta">La única teoría de la versión 0.2 para la tablestaca.</p>
          </div>
          <NumberField
            ctx={ctx}
            path="design.passive_factor_of_safety"
            label="Factor de seguridad del pasivo FS_p"
            hint={eff.fsIsDefault ? 'Sin escribir: por omisión 1. Debe ser 1 o más.' : 'Debe ser 1 o más.'}
          />
          <NumberField
            ctx={ctx}
            path="design.embedment_increase"
            label="Incremento de la ficha"
            unit="—"
            hint={eff.increaseIsDefault ? 'Sin escribir: por omisión 0 (fracción, ≥ 0).' : 'Fracción ≥ 0 de D; 0 si no se aumenta.'}
          />
        </Section>
      ) : null}
    </>
  );
}


/** Formulario de un paso de un tipo de la versión 0.2 (la Parte 1 usa WallForm). Lista arriba los errores del paso. */
export function WallForm02({ ctx, onReplace, kind, step }: WallForm02Props) {
  const mine = ctx.issues.filter((issue) => stepOfPath(kind, issue.path) === step);
  return (
    <div className="wall-form">
      {mine.length > 0 ? (
        <div className="wall-error" role="alert">
          <strong>Revise este paso:</strong>
          <ul className="wall-issue-list">
            {mine.map((issue, i) => (
              <li key={i}>
                <code>{issue.path || NO_VALUE}</code>: <Sub text={issue.message} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {kind === 'cantilever_retaining' ? <RetainingForm ctx={ctx} onReplace={onReplace} step={step} /> : null}
      {kind === 'earth_thrust' ? <EarthThrustForm ctx={ctx} onReplace={onReplace} step={step} /> : null}
      {kind === 'cantilever_sheet_pile' ? <SheetPileForm ctx={ctx} onReplace={onReplace} step={step} /> : null}
    </div>
  );
}

