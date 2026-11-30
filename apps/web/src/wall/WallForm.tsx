// Formulario de la Parte 1 (MB-WB): el documento .ogw.json por secciones, con la unidad en cada campo. Pinta; la lógica
// (rutas, omisiones, validación local, tabla 6) vive en form.ts. Cada cambio sale por `onSet(ruta, valor)`; un campo
// vacío quita el dato del documento (`undefined`), así que lo ausente sigue ausente.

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
} from './form';
import { table6Cite } from './results';
import { ScrollRegion, Sub } from './labels';
import { plainSub } from './plainSub';
import { NO_VALUE } from './format';
import { NumberField, SelectField, Section, TextField, fieldId, showDecimal, parseDecimal, useDraftReport, type FormContext } from './formFields';
import { stepOfPath } from './state/steps';
import { fieldLabelOf, subsectionTitle } from './fieldLabels';
import type { WallCatalogEntry, WallSoilName, WallDensityName } from './types';

// ── Terreno ─────────────────────────────────────────────────────────────────────────────────────────────────

function SoilFields({ ctx, base, title }: { ctx: FormContext; base: 'ground.retained' | 'ground.below_subgrade'; title: string }) {
  return (
    <>
      <p className="wall-subhead">{title}</p>
      <NumberField ctx={ctx} path={`${base}.unit_weight`} label={fieldLabelOf('soldier_pile_lagging', `${base}.unit_weight`)} unit="kN/m³" required />
      <NumberField ctx={ctx} path={`${base}.friction_angle`} label={fieldLabelOf('soldier_pile_lagging', `${base}.friction_angle`)} unit="°" required />
      <NumberField ctx={ctx} path={`${base}.cohesion`} label={fieldLabelOf('soldier_pile_lagging', `${base}.cohesion`)} unit="kPa" hint="Solo arena sin cohesión (0) en la versión 0.1." required />
    </>
  );
}

function GroundSection({ ctx }: { ctx: FormContext }) {
  const eff = effective(ctx.doc);
  return (
    <Section id="wf-sec-terreno" title="Terreno">
      <SoilFields ctx={ctx} base="ground.retained" title={subsectionTitle('soldier_pile_lagging', 'ground.retained')} />
      <SoilFields ctx={ctx} base="ground.below_subgrade" title={subsectionTitle('soldier_pile_lagging', 'ground.below_subgrade')} />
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
      <TextField ctx={ctx} path="meta.id" label={fieldLabelOf('soldier_pile_lagging', 'meta.id')} required hint="Sin espacios ni acentos: sale en el nombre del archivo." />
      <TextField ctx={ctx} path="meta.title" label={fieldLabelOf('soldier_pile_lagging', 'meta.title')} required />
      <NumberField ctx={ctx} path="wall.height" label={fieldLabelOf('soldier_pile_lagging', 'wall.height')} unit="m" required />
      <NumberField ctx={ctx} path="wall.shaft_diameter" label={fieldLabelOf('soldier_pile_lagging', 'wall.shaft_diameter')} unit="m" required />
      <NumberField ctx={ctx} path="wall.length" label={fieldLabelOf('soldier_pile_lagging', 'wall.length')} unit="m" required />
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
        <label htmlFor={fieldId('anchors.bond.mode')}>
          <Sub text="Transferencia última del bulbo q_u" />
        </label>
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
        <NumberField ctx={ctx} path="anchors.bond.ultimate_transfer" label={fieldLabelOf('soldier_pile_lagging', 'anchors.bond.ultimate_transfer')} unit="kN/m" required />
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
      <NumberField ctx={ctx} path="anchors.rows[0].depth" label={fieldLabelOf('soldier_pile_lagging', 'anchors.rows[0].depth')} unit="m" required />
      <NumberField ctx={ctx} path="anchors.rows[1].depth" label={fieldLabelOf('soldier_pile_lagging', 'anchors.rows[1].depth')} unit="m" required />
      <NumberField ctx={ctx} path="anchors.inclination" label={fieldLabelOf('soldier_pile_lagging', 'anchors.inclination')} unit="°" required />
      <NumberField ctx={ctx} path="anchors.spacing" label={fieldLabelOf('soldier_pile_lagging', 'anchors.spacing')} unit="m" required />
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
        <NumberField ctx={ctx} path="anchors.tendon.strand_smts" label={fieldLabelOf('soldier_pile_lagging', 'anchors.tendon.strand_smts')} unit="kN" required />
      ) : null}
      <TransferField ctx={ctx} />
      <NumberField ctx={ctx} path="anchors.bond.factor_of_safety" label={fieldLabelOf('soldier_pile_lagging', 'anchors.bond.factor_of_safety')} required />
      <NumberField ctx={ctx} path="anchors.bond.min_length" label={fieldLabelOf('soldier_pile_lagging', 'anchors.bond.min_length')} unit="m" required />
      <NumberField ctx={ctx} path="anchors.bond.max_length" label={fieldLabelOf('soldier_pile_lagging', 'anchors.bond.max_length')} unit="m" required />
      <NumberField ctx={ctx} path="anchors.bond.length_step" label={fieldLabelOf('soldier_pile_lagging', 'anchors.bond.length_step')} unit="m" required />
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
      <NumberField ctx={ctx} path="anchors.min_cover" label={fieldLabelOf('soldier_pile_lagging', 'anchors.min_cover')} unit="m" required />
    </Section>
  );
}

// ── Pilas ───────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Celda numérica del catálogo. Un texto que no es número se guarda tal cual en el documento (lo marca el motor): es un
 * borrador inválido, y la página lo avisa (MB-E16 punto 8). La celda `id` no es numérica.
 */
function CatalogCell({
  ctx,
  label,
  draftKey,
  shown,
  numeric,
  onText,
}: {
  ctx: FormContext;
  label: string;
  draftKey: string;
  shown: string;
  numeric: boolean;
  onText: (text: string) => void;
}) {
  useDraftReport(ctx, draftKey, label, numeric && shown.trim() !== '' && parseDecimal(shown) === null ? shown : null);
  return <input className="wall-input wall-input-compact" type="text" aria-label={plainSub(label)} value={shown} onChange={(event) => onText(event.target.value)} />;
}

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
          <Sub text={issue.message} />
        </p>
      ))}
      <ScrollRegion name="Perfiles del catálogo propio">
        <table className="wall-table">
          <caption className="visually-hidden">Perfiles del catálogo propio</caption>
          <thead>
            <tr>
              <th scope="col">Identificador</th>
              <th scope="col"><Sub text="S_x (cm³)" /></th>
              <th scope="col">d (mm)</th>
              <th scope="col"><Sub text="b_f (mm)" /></th>
              <th scope="col">
                <span className="visually-hidden">Quitar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => (
              <tr key={i}>
                {(['id', 'section_modulus', 'depth', 'flange_width'] as const).map((key) => {
                  const numeric = key !== 'id';
                  const shown = key === 'id' ? String(entry.id ?? '') : typeof entry[key] === 'string' ? (entry[key] as string) : showDecimal(entry[key]);
                  return (
                    <td key={key}>
                      <CatalogCell
                        ctx={ctx}
                        label={`Perfil ${i + 1}, ${key}`}
                        draftKey={`pile.catalog[${i}].${key}`}
                        shown={shown}
                        numeric={numeric}
                        onText={(text) => {
                          // Un número válido entra como número; un texto a medio escribir se guarda tal cual (lo marca el motor).
                          const parsed = numeric ? parseDecimal(text) : text;
                          const next = text.trim() === '' ? undefined : (parsed ?? text);
                          const rows = entries.map((row, j) => (j === i ? { ...row, [key]: next } : row));
                          setRows(rows);
                        }}
                      />
                    </td>
                  );
                })}
                <td>
                  <button type="button" className="gs-btn" onClick={() => setRows(entries.filter((_, j) => j !== i))}>
                    Quitar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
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
      <NumberField ctx={ctx} path="pile.steel_yield" label={fieldLabelOf('soldier_pile_lagging', 'pile.steel_yield')} unit="MPa" required />
      <NumberField ctx={ctx} path="pile.allowable_ratio" label={fieldLabelOf('soldier_pile_lagging', 'pile.allowable_ratio')} hint="0,55 en FHWA; máximo 1." required />
      <NumberField ctx={ctx} path="pile.radial_clearance" label={fieldLabelOf('soldier_pile_lagging', 'pile.radial_clearance')} unit="m" required />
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
      <NumberField ctx={ctx} path="pile.embedment.factor_of_safety" label={fieldLabelOf('soldier_pile_lagging', 'pile.embedment.factor_of_safety')} required />
      <NumberField ctx={ctx} path="pile.embedment.length_step" label={fieldLabelOf('soldier_pile_lagging', 'pile.embedment.length_step')} unit="m" required />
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
          <NumberField ctx={ctx} path="optimization.spacing.from" label={fieldLabelOf('soldier_pile_lagging', 'optimization.spacing.from')} unit="m" required />
          <NumberField ctx={ctx} path="optimization.spacing.to" label={fieldLabelOf('soldier_pile_lagging', 'optimization.spacing.to')} unit="m" required />
          <NumberField ctx={ctx} path="optimization.spacing.step" label={fieldLabelOf('soldier_pile_lagging', 'optimization.spacing.step')} unit="m" required />
          <NumberField ctx={ctx} path="optimization.inclination.from" label={fieldLabelOf('soldier_pile_lagging', 'optimization.inclination.from')} unit="°" required />
          <NumberField ctx={ctx} path="optimization.inclination.to" label={fieldLabelOf('soldier_pile_lagging', 'optimization.inclination.to')} unit="°" required />
          <NumberField ctx={ctx} path="optimization.inclination.step" label={fieldLabelOf('soldier_pile_lagging', 'optimization.inclination.step')} unit="°" required />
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

/** Un paso del berlinés (`wallSteps`): solo las secciones de ese paso. Los errores del paso van arriba. */
export function WallForm({ ctx, step }: { ctx: FormContext; step: string }) {
  const mine = ctx.issues.filter((issue) => stepOfPath('soldier_pile_lagging', issue.path) === step);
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
      {step === 'terreno' ? <GroundSection ctx={ctx} /> : null}
      {step === 'muro' ? <WallSection ctx={ctx} /> : null}
      {step === 'anclajes' ? <AnchorsSection ctx={ctx} /> : null}
      {step === 'pilas' ? <PilesSection ctx={ctx} /> : null}
      {step === 'optimizacion' ? <OptimizationSection ctx={ctx} /> : null}
    </div>
  );
}

