// Formulario de la Parte 1 (MB-WB): el documento .ogw.json por secciones, con la unidad en cada campo. Pinta; la lógica
// (rutas, omisiones, validación local, tabla 6) vive en form.ts. Cada cambio sale por `onSet(ruta, valor)`; un campo
// vacío quita el dato del documento (`undefined`), así que lo ausente sigue ausente.

import { useEffect, useState, type ReactNode } from 'react';
import {
  BUILTIN_CATALOG,
  DENSITY_LABELS,
  SOIL_LABELS,
  TABLE6_CITATION,
  densitiesOf,
  effective,
  getAt,
  issuesAt,
  table6Row,
  unboundedDefault,
  type Doc,
  type Issue,
} from './form';
import { table6Cite } from './results';
import { NO_VALUE } from './format';
import type { WallCatalogEntry, WallSoilName, WallDensityName } from './types';

export interface FormContext {
  doc: Doc;
  issues: Issue[];
  onSet: (path: string, value: unknown) => void;
}

/** Identificador del DOM para una ruta del contrato. */
export function fieldId(path: string): string {
  return `wf-${path.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

/** Número con coma decimal (`2,5`); el punto también vale al escribir. `null` si no es un número. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function showDecimal(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value).replace('.', ',') : '';
}

function errorsFor(ctx: FormContext, path: string, required: boolean, value: unknown): string[] {
  const messages = issuesAt(ctx.issues, path).map((issue) => issue.message);
  if (required && value === undefined) messages.unshift('obligatorio');
  return messages;
}

interface FieldShellProps {
  ctx: FormContext;
  path: string;
  label: string;
  unit?: string;
  hint?: string;
  required?: boolean;
  value: unknown;
  children: ReactNode;
}

function FieldShell({ ctx, path, label, unit, hint, required, value, children }: FieldShellProps) {
  const id = fieldId(path);
  const errors = errorsFor(ctx, path, required === true, value);
  return (
    <div className="wall-field">
      <label htmlFor={id}>
        {label}
        {unit ? <span className="wall-unit"> ({unit})</span> : null}
      </label>
      {children}
      {hint ? <p className="wall-meta">{hint}</p> : null}
      {errors.map((message, i) => (
        <p key={i} className="wall-issue" id={`${id}-error-${i}`}>
          {message}
        </p>
      ))}
    </div>
  );
}

interface NumberFieldProps {
  ctx: FormContext;
  path: string;
  label: string;
  unit?: string;
  hint?: string;
  required?: boolean;
  integer?: boolean;
}

/** Campo numérico con borrador: escribir «2,» o «-» no pierde lo que lleva escrito; solo los números válidos llegan al documento. */
function NumberField({ ctx, path, label, unit, hint, required, integer }: NumberFieldProps) {
  const value = getAt(ctx.doc, path);
  const [draft, setDraft] = useState(showDecimal(value));
  useEffect(() => {
    setDraft((current) => (parseDecimal(current) === value ? current : showDecimal(value)));
  }, [value]);
  const id = fieldId(path);
  const errors = issuesAt(ctx.issues, path).length > 0 || (required && value === undefined);
  return (
    <FieldShell ctx={ctx} path={path} label={label} unit={unit} hint={hint} required={required} value={value}>
      <input
        id={id}
        className="wall-input"
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        aria-invalid={errors || undefined}
        aria-describedby={errors ? `${id}-error-0` : undefined}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          if (text.trim() === '') {
            ctx.onSet(path, undefined);
            return;
          }
          const number = parseDecimal(text);
          if (number !== null) ctx.onSet(path, integer ? Math.trunc(number) : number);
        }}
      />
    </FieldShell>
  );
}

interface TextFieldProps {
  ctx: FormContext;
  path: string;
  label: string;
  hint?: string;
  required?: boolean;
}

function TextField({ ctx, path, label, hint, required }: TextFieldProps) {
  const value = getAt(ctx.doc, path);
  return (
    <FieldShell ctx={ctx} path={path} label={label} hint={hint} required={required} value={value}>
      <input
        id={fieldId(path)}
        className="wall-input"
        type="text"
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => ctx.onSet(path, event.target.value === '' && !required ? undefined : event.target.value)}
      />
    </FieldShell>
  );
}

interface Option {
  value: string;
  label: string;
}

function SelectField({
  ctx,
  path,
  label,
  options,
  hint,
  fallback,
  onPick,
}: {
  ctx: FormContext;
  path: string;
  label: string;
  options: Option[];
  hint?: string;
  fallback?: string;
  onPick?: (value: string) => void;
}) {
  const value = getAt(ctx.doc, path);
  const current = typeof value === 'string' ? value : (fallback ?? '');
  const known = options.some((o) => o.value === current);
  return (
    <FieldShell ctx={ctx} path={path} label={label} hint={hint} value={value}>
      <select
        id={fieldId(path)}
        className="wall-input"
        value={current}
        onChange={(event) => (onPick ? onPick(event.target.value) : ctx.onSet(path, event.target.value))}
      >
        {known ? null : (
          <option value={current} disabled>
            {current === '' ? 'Sin valor' : `${current} (no admitido)`}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

function Section({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: string }) {
  return (
    <section className="wall-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {note ? <p className="wall-meta">{note}</p> : null}
      <div className="wall-grid">{children}</div>
    </section>
  );
}

// ── Terreno ─────────────────────────────────────────────────────────────────────────────────────────────────

function SoilFields({ ctx, base, title }: { ctx: FormContext; base: 'ground.retained' | 'ground.below_subgrade'; title: string }) {
  return (
    <>
      <p className="wall-subhead">{title}</p>
      <NumberField ctx={ctx} path={`${base}.unit_weight`} label="Peso unitario γ" unit="kN/m³" required />
      <NumberField ctx={ctx} path={`${base}.friction_angle`} label="Ángulo de fricción φ′" unit="°" required />
      <NumberField ctx={ctx} path={`${base}.cohesion`} label="Cohesión c′" unit="kPa" hint="Solo arena sin cohesión (0) en la versión 0.1." required />
    </>
  );
}

function GroundSection({ ctx }: { ctx: FormContext }) {
  const eff = effective(ctx.doc);
  return (
    <Section id="wf-sec-terreno" title="Terreno">
      <SoilFields ctx={ctx} base="ground.retained" title="Estrato 1: retenido, sobre el fondo" />
      <SoilFields ctx={ctx} base="ground.below_subgrade" title="Estrato 2: bajo el fondo de la excavación" />
      <NumberField
        ctx={ctx}
        path="ground.surcharge"
        label="Sobrecarga uniforme q_s"
        unit="kPa"
        hint={eff.surchargeIsDefault ? 'Sin escribir: por omisión 0 kPa. Escribir un valor lo añade al documento.' : undefined}
      />
      <SelectField
        ctx={ctx}
        path="ground.water"
        label="Nivel freático"
        options={[{ value: 'none', label: 'Sin nivel freático' }]}
        fallback="none"
        hint="En la versión 0.1 solo se admite «none»."
      />
    </Section>
  );
}

// ── Muro ────────────────────────────────────────────────────────────────────────────────────────────────────

function WallSection({ ctx }: { ctx: FormContext }) {
  return (
    <Section id="wf-sec-muro" title="Muro y documento" note="Unidades SI: m, kN, kN/m³, kPa, MPa y grados.">
      <TextField ctx={ctx} path="meta.id" label="Identificador" required hint="Sin espacios ni acentos: sale en el nombre del archivo." />
      <TextField ctx={ctx} path="meta.title" label="Título" required />
      <NumberField ctx={ctx} path="wall.height" label="Altura de la excavación H" unit="m" required />
      <NumberField ctx={ctx} path="wall.shaft_diameter" label="Diámetro de la perforación b" unit="m" required />
      <NumberField ctx={ctx} path="wall.length" label="Longitud del muro L" unit="m" required />
    </Section>
  );
}

// ── Anclajes ────────────────────────────────────────────────────────────────────────────────────────────────

function TransferField({ ctx }: { ctx: FormContext }) {
  const transfer = getAt(ctx.doc, 'anchors.bond.ultimate_transfer');
  const isTable = typeof transfer === 'object' && transfer !== null;
  const table = isTable ? (transfer as Doc) : null;
  const soil = typeof table?.soil === 'string' ? table.soil : 'sand';
  const densities = densitiesOf(soil);
  const density = typeof table?.density === 'string' ? table.density : (densities[0] ?? 'loose');
  const row = table6Row(soil, density);

  function setMode(mode: string) {
    if (mode === 'number') {
      const kept = row?.transfer ?? (typeof transfer === 'number' ? transfer : 100);
      ctx.onSet('anchors.bond.ultimate_transfer', kept);
    } else {
      ctx.onSet('anchors.bond.ultimate_transfer', { table: 'fhwa_table_6', soil: 'sand', density: 'medium_dense' });
    }
  }

  function setTable(next: Doc) {
    ctx.onSet('anchors.bond.ultimate_transfer', next);
  }

  const soilOptions = (Object.keys(SOIL_LABELS) as WallSoilName[]).map((value) => ({ value, label: SOIL_LABELS[value] }));
  const densityOptions = densities.map((value) => ({ value, label: DENSITY_LABELS[value as WallDensityName] }));

  return (
    <>
      <div className="wall-field wall-span">
        <label htmlFor={fieldId('anchors.bond.mode')}>Transferencia última del bulbo q_u</label>
        <select id={fieldId('anchors.bond.mode')} className="wall-input" value={isTable ? 'table' : 'number'} onChange={(e) => setMode(e.target.value)}>
          <option value="number">Número (kN/m)</option>
          <option value="table">Fila de la tabla 6 de FHWA</option>
        </select>
      </div>
      {isTable ? (
        <>
          <div className="wall-field">
            <label htmlFor={fieldId('anchors.bond.soil')}>Tipo de suelo (tabla 6)</label>
            <select
              id={fieldId('anchors.bond.soil')}
              className="wall-input"
              value={soil}
              onChange={(e) => {
                const nextSoil = e.target.value;
                const nextDensity = densitiesOf(nextSoil)[0] ?? '';
                setTable({ ...(table ?? {}), table: 'fhwa_table_6', soil: nextSoil, density: nextDensity });
              }}
            >
              {soilOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="wall-field">
            <label htmlFor={fieldId('anchors.bond.density')}>Densidad o consistencia</label>
            <select
              id={fieldId('anchors.bond.density')}
              className="wall-input"
              value={density}
              onChange={(e) => setTable({ ...(table ?? {}), table: 'fhwa_table_6', soil, density: e.target.value })}
            >
              {densityOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="wall-meta wall-cite" data-table6>
              {row ? (
                <>
                  Valor de la tabla: <strong className="num">{row.transfer} kN/m</strong> · {table6Cite(soil, density)} · {TABLE6_CITATION}
                </>
              ) : (
                'Combinación no válida de la tabla 6.'
              )}
            </p>
          </div>
          <NumberField ctx={ctx} path="anchors.bond.ultimate_transfer.spt_n" label="N del SPT corregido (opcional)" hint="Solo para el aviso de densidad; entero ≥ 0." integer />
        </>
      ) : (
        <NumberField ctx={ctx} path="anchors.bond.ultimate_transfer" label="Transferencia última q_u" unit="kN/m" required />
      )}
    </>
  );
}

/** χ automático del contrato (MB-12): máx(1,5 m; H/5). Es el valor que el motor usa con «auto», no un dato nuevo. */
export function marginAuto(height: unknown): number {
  return typeof height === 'number' && height > 0 ? Math.max(1.5, height / 5) : 1.5;
}

function AnchorsSection({ ctx }: { ctx: FormContext }) {
  const tendonType = getAt(ctx.doc, 'anchors.tendon.type') === 'bar' ? 'bar' : 'strand';
  const eff = effective(ctx.doc);
  const unbondedDefaultValue = unboundedDefault(ctx.doc);
  const margin = getAt(ctx.doc, 'anchors.unbonded.margin');
  const marginMode = typeof margin === 'number' ? 'meters' : 'auto';
  return (
    <Section id="wf-sec-anclajes" title="Anclajes" note="Dos filas: la fila 1 es la superior.">
      <NumberField ctx={ctx} path="anchors.rows[0].depth" label="Profundidad de la fila 1, z₁" unit="m" required />
      <NumberField ctx={ctx} path="anchors.rows[1].depth" label="Profundidad de la fila 2, z₂" unit="m" required />
      <NumberField ctx={ctx} path="anchors.inclination" label="Inclinación θ bajo la horizontal" unit="°" required />
      <NumberField ctx={ctx} path="anchors.spacing" label="Separación entre pilas s" unit="m" required />
      <SelectField
        ctx={ctx}
        path="anchors.tendon.type"
        label="Elemento de anclaje"
        options={[
          { value: 'strand', label: 'Torón' },
          { value: 'bar', label: 'Barra' },
        ]}
        fallback={tendonType}
        onPick={(value) => ctx.onSet('anchors.tendon', value === 'bar' ? { type: 'bar' } : { type: 'strand', strand_smts: getAt(ctx.doc, 'anchors.tendon.strand_smts') })}
      />
      {tendonType === 'strand' ? (
        <NumberField ctx={ctx} path="anchors.tendon.strand_smts" label="Carga de rotura especificada del torón SMTS" unit="kN" required />
      ) : null}
      <TransferField ctx={ctx} />
      <NumberField ctx={ctx} path="anchors.bond.factor_of_safety" label="Factor de seguridad del bulbo FS_b" required />
      <NumberField ctx={ctx} path="anchors.bond.min_length" label="Longitud mínima del bulbo" unit="m" required />
      <NumberField ctx={ctx} path="anchors.bond.max_length" label="Longitud máxima del bulbo" unit="m" required />
      <NumberField ctx={ctx} path="anchors.bond.length_step" label="Paso de redondeo del bulbo Δ_b" unit="m" required />
      <TextField ctx={ctx} path="anchors.bond.justification" label="Justificación de q_u (opcional)" hint="Se copia a las hipótesis del informe." />
      <NumberField
        ctx={ctx}
        path="anchors.unbonded.min_length"
        label="Tramo libre mínimo L_f,mín"
        unit="m"
        hint={
          eff.unboundedMinIsDefault
            ? `Sin escribir: por omisión ${String(unbondedDefaultValue).replace('.', ',')} m (${tendonType === 'bar' ? 'barra' : 'torón'}).`
            : undefined
        }
      />
      <div className="wall-field">
        <label htmlFor={fieldId('anchors.unbonded.margin_mode')}>Margen normal χ al plano crítico</label>
        <select
          id={fieldId('anchors.unbonded.margin_mode')}
          className="wall-input"
          value={marginMode}
          onChange={(e) => ctx.onSet('anchors.unbonded.margin', e.target.value === 'meters' ? marginAuto(getAt(ctx.doc, 'wall.height')) : 'auto')}
        >
          <option value="auto">Automático: máx(1,5 m; H/5)</option>
          <option value="meters">Un valor en metros</option>
        </select>
        {marginMode === 'meters' ? <NumberField ctx={ctx} path="anchors.unbonded.margin" label="Margen χ" unit="m" /> : null}
      </div>
      <NumberField ctx={ctx} path="anchors.min_cover" label="Recubrimiento mínimo del bulbo superior c_mín" unit="m" required />
    </Section>
  );
}

// ── Pilas ───────────────────────────────────────────────────────────────────────────────────────────────────

function CatalogEditor({ ctx }: { ctx: FormContext }) {
  const catalog = getAt(ctx.doc, 'pile.catalog');
  const entries: Doc[] = Array.isArray(catalog) ? (catalog as Doc[]) : [];
  const issues = issuesAt(ctx.issues, 'pile.catalog');
  function setRows(rows: Doc[]) {
    ctx.onSet('pile.catalog', rows);
  }
  return (
    <div className="wall-catalog wall-span">
      <p className="wall-meta">
        Catálogo propio: el motor ordena los perfiles por módulo de sección creciente. Se empieza con los cinco W integrados.
      </p>
      {issues.map((issue, i) => (
        <p key={i} className="wall-issue">
          {issue.message}
        </p>
      ))}
      <table className="wall-table">
        <caption className="visually-hidden">Perfiles del catálogo propio</caption>
        <thead>
          <tr>
            <th scope="col">Identificador</th>
            <th scope="col">S_x (cm³)</th>
            <th scope="col">d (mm)</th>
            <th scope="col">b_f (mm)</th>
            <th scope="col">
              <span className="visually-hidden">Quitar</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={i}>
              {(['id', 'section_modulus', 'depth', 'flange_width'] as const).map((key) => (
                <td key={key}>
                  <input
                    className="wall-input wall-input-compact"
                    type="text"
                    aria-label={`Perfil ${i + 1}, ${key}`}
                    value={key === 'id' ? String(entry.id ?? '') : typeof entry[key] === 'string' ? (entry[key] as string) : showDecimal(entry[key])}
                    onChange={(event) => {
                      // Un número válido entra como número; un texto a medio escribir se guarda tal cual (lo marca el motor).
                      const text = event.target.value;
                      const parsed = key === 'id' ? text : parseDecimal(text);
                      const next = text.trim() === '' ? undefined : (parsed ?? text);
                      const rows = entries.map((row, j) => (j === i ? { ...row, [key]: next } : row));
                      setRows(rows);
                    }}
                  />
                </td>
              ))}
              <td>
                <button type="button" className="gs-btn" onClick={() => setRows(entries.filter((_, j) => j !== i))}>
                  Quitar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="wall-actions">
        <button
          type="button"
          className="gs-btn"
          onClick={() => setRows([...entries, { id: `perfil-${entries.length + 1}`, section_modulus: 0, depth: 0, flange_width: 0 }])}
        >
          Añadir perfil
        </button>
        <button type="button" className="gs-btn" onClick={() => ctx.onSet('pile.catalog', 'builtin_w_shapes')}>
          Usar el catálogo integrado
        </button>
      </div>
    </div>
  );
}

function PilesSection({ ctx }: { ctx: FormContext }) {
  const catalog = getAt(ctx.doc, 'pile.catalog');
  const custom = Array.isArray(catalog);
  const eff = effective(ctx.doc);
  return (
    <Section id="wf-sec-pilas" title="Pilas">
      <NumberField ctx={ctx} path="pile.steel_yield" label="Límite elástico del acero f_y" unit="MPa" required />
      <NumberField ctx={ctx} path="pile.allowable_ratio" label="Fracción admisible en flexión r" hint="0,55 en FHWA; máximo 1." required />
      <NumberField ctx={ctx} path="pile.radial_clearance" label="Holgura radial de la perforación" unit="m" required />
      <div className="wall-field">
        <label htmlFor={fieldId('pile.catalog.mode')}>Catálogo de perfiles</label>
        <select
          id={fieldId('pile.catalog.mode')}
          className="wall-input"
          value={custom ? 'custom' : 'builtin'}
          onChange={(e) => {
            if (e.target.value === 'custom') {
              ctx.onSet('pile.catalog', BUILTIN_CATALOG.map((p: WallCatalogEntry) => ({ ...p })));
            } else {
              ctx.onSet('pile.catalog', 'builtin_w_shapes');
            }
          }}
        >
          <option value="builtin">Integrado: cinco W de AISC v16.0</option>
          <option value="custom">Propio (en el documento)</option>
        </select>
        {eff.catalogBuiltin ? null : <p className="wall-meta">Catálogo propio: se lee el de este documento.</p>}
      </div>
      {custom ? <CatalogEditor ctx={ctx} /> : null}
      <p className="wall-subhead">Empotramiento (Broms, FHWA §5.5.2.1)</p>
      <div className="wall-field">
        <label htmlFor={fieldId('pile.embedment.method')}>Método</label>
        <select id={fieldId('pile.embedment.method')} className="wall-input" value="broms" disabled>
          <option value="broms">Broms</option>
        </select>
      </div>
      <div className="wall-field wall-check-field">
        <label className="wall-check">
          <input
            id={fieldId('pile.embedment.active_pressure')}
            type="checkbox"
            checked={eff.activePressure}
            onChange={(e) => ctx.onSet('pile.embedment.active_pressure', e.target.checked)}
          />
          Con el empuje activo bajo el fondo (FHWA §5.5.3)
        </label>
        {eff.activePressureIsDefault ? <p className="wall-meta">Sin escribir: por omisión sí. El informe trae también la variante sin activo.</p> : null}
      </div>
      <NumberField ctx={ctx} path="pile.embedment.factor_of_safety" label="Factor de seguridad del pasivo FS_p" required />
      <NumberField ctx={ctx} path="pile.embedment.length_step" label="Paso de redondeo del empotramiento Δ_D" unit="m" required />
    </Section>
  );
}

// ── Optimización ───────────────────────────────────────────────────────────────────────────────────────────

const INITIAL_SWEEP = {
  spacing: { from: 2, to: 3.6, step: 0.2 },
  inclination: { from: 10, to: 30, step: 5 },
};

function OptimizationSection({ ctx }: { ctx: FormContext }) {
  const enabled = getAt(ctx.doc, 'optimization') !== undefined;
  const eff = effective(ctx.doc);
  return (
    <Section id="wf-sec-optimizacion" title="Optimización" note="Sin esta sección no hay barrido: el informe trae solo el diseño del documento.">
      <div className="wall-field wall-span wall-check-field">
        <label className="wall-check">
          <input
            id={fieldId('optimization.enabled')}
            type="checkbox"
            checked={enabled}
            onChange={(e) => ctx.onSet('optimization', e.target.checked ? structuredClone(INITIAL_SWEEP) : undefined)}
          />
          Barrido de alternativas
        </label>
        {enabled ? <p className="wall-meta">Al activarlo se usan los valores del ejemplo de FHWA (s de 2,0 a 3,6 m, θ de 10° a 30°).</p> : null}
      </div>
      {enabled ? (
        <>
          <NumberField ctx={ctx} path="optimization.spacing.from" label="Separación s: desde" unit="m" required />
          <NumberField ctx={ctx} path="optimization.spacing.to" label="Separación s: hasta" unit="m" required />
          <NumberField ctx={ctx} path="optimization.spacing.step" label="Separación s: paso" unit="m" required />
          <NumberField ctx={ctx} path="optimization.inclination.from" label="Inclinación θ: desde" unit="°" required />
          <NumberField ctx={ctx} path="optimization.inclination.to" label="Inclinación θ: hasta" unit="°" required />
          <NumberField ctx={ctx} path="optimization.inclination.step" label="Inclinación θ: paso" unit="°" required />
          <SelectField
            ctx={ctx}
            path="optimization.objective.embedment"
            label="Empotramiento del objetivo"
            options={[
              { value: 'minimum', label: 'Mínimo, D_mín' },
              { value: 'adopted', label: 'Adoptado, D (paso Δ_D)' },
            ]}
            fallback={eff.objectiveEmbedment}
          />
          <SelectField
            ctx={ctx}
            path="optimization.objective.count"
            label="Número de pilas"
            options={[
              { value: 'ceil', label: 'Entero: N = ⌈L/s⌉' },
              { value: 'linear', label: 'Lineal: N = L/s' },
            ]}
            fallback={eff.objectiveCount}
          />
        </>
      ) : null}
    </Section>
  );
}

/** Todo el formulario, con la lista de errores locales arriba. Sin datos inventados: un campo vacío queda vacío. */
export function WallForm({ ctx }: { ctx: FormContext }) {
  return (
    <div className="wall-form">
      {ctx.issues.length > 0 ? (
        <div className="wall-error" role="alert">
          <strong>Revise el documento:</strong>
          <ul className="wall-issue-list">
            {ctx.issues.map((issue, i) => (
              <li key={i}>
                <code>{issue.path || NO_VALUE}</code>: {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <GroundSection ctx={ctx} />
      <WallSection ctx={ctx} />
      <AnchorsSection ctx={ctx} />
      <PilesSection ctx={ctx} />
      <OptimizationSection ctx={ctx} />
    </div>
  );
}
