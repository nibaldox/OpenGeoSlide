// Formulario de los seis pasos del muro continuo anclado (MB3-E9 E-3). Pinta; la lógica del documento vive en `lists03.ts`, `missing03.ts` y `validate03.ts`, y las piezas de
// campo compartidas con la Parte 1 y la 2 se reutilizan de `formFields.tsx` (NumberField, TextField, Section: borradores por ruta, rótulos y errores asociados).
//
// Los campos condicionales salen del documento: `profile_spacing` solo con pilotes secantes; el largo del empotramiento solo con «dado»; `c_u` por estrato solo con
// revisión de fondo; las columnas de adherencia por estrato solo con `by_stratum`; Nc solo con Terzaghi y Bjerrum y Eide; L solo con Das y Chang; la sección solo con pilotes
// secantes (con muro pantalla o tablestaca el paso explica por qué no aplica). c′ = 0 va fijo, con su pista; z_e vale H si no se escribe.

import './form03.css';
import type { ReactNode } from 'react';
import type { Doc } from '../../form';
import { fieldId, NumberField, Section, TextField, type FormContext } from '../../formFields';
import { Sub } from '../../labels';
import { EngineText } from '../engineText';
import type { AnchoredFormProps } from '../module';
import { Errors03, CheckField03, GoTo03, ModeNumberField03, OverrideField03, PickField03, TransferField03, describe03 } from './fields03';
import { labelOf03, rowTitle03, stratumTitle03 } from './labels03';
import { ListEditor03 } from './ListEditor03';
import { setAt03 } from './lists03';
import { missingByStep03 } from './missing03';
import { stepOfPath03 } from './steps03';
import { dec } from './summaries03';
import { valueAt03 } from './validate03';

type Replace = (doc: Doc, key?: string) => void;
interface StepProps {
  ctx: FormContext;
  onReplace: Replace;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const num = (x: unknown, max = 2): string | undefined => (isNum(x) ? dec(x, max) : undefined);

/** Una sección cuyo encabezado es el destino de «Ir al campo» de una ruta raíz del documento (`meta`, `wall`, `ground`, `anchors`: MB3-E14 C1-5): lleva el id de la ruta y `tabIndex=-1`. */
function RootSection({ root, title, note, children }: { root: string; title: string; note?: string; children: ReactNode }) {
  const id = fieldId(root);
  return (
    <section className="wall-section" aria-labelledby={id}>
      <h3 id={id} tabIndex={-1}>
        {title}
      </h3>
      {note ? <p className="wall-meta">{note}</p> : null}
      <div className="wall-grid">{children}</div>
    </section>
  );
}

const CONSTRUCTIONS = [
  { value: 'secant_pile', label: 'Pilotes secantes' },
  { value: 'diaphragm', label: 'Muro pantalla' },
  { value: 'sheet_pile', label: 'Tablestaca' },
];

/** Muro: documento, construcción, altura, empotramiento y capacidad de corte. */
function MuroStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const construction = typeof at('wall.construction') === 'string' ? (at('wall.construction') as string) : '';
  const secant = construction === 'secant_pile';
  const embedded = at('wall.embedment.method') === 'given';
  return (
    <>
      <RootSection root="meta" title="Documento" note="Unidades SI: m, kN/m³, kPa y grados.">
        <TextField ctx={ctx} path="meta.id" label={labelOf03('meta.id')} required hint="Sin espacios ni acentos: sale en el nombre del archivo." />
        <TextField ctx={ctx} path="meta.title" label={labelOf03('meta.title')} required />
      </RootSection>
      <RootSection root="wall" title="Muro" note="Muro continuo con filas de anclajes: la altura excavada H y cómo se construye.">
        <PickField03
          ctx={ctx}
          path="wall.construction"
          label={labelOf03('wall.construction')}
          value={construction}
          options={CONSTRUCTIONS}
          onPick={(next) => {
            let doc = setAt03(ctx.doc, 'wall.construction', next);
            // Con muro pantalla o tablestaca no se usan ni la separación de perfiles ni el catálogo de la sección (el motor los rechaza).
            if (next !== 'secant_pile') doc = setAt03(setAt03(doc, 'wall.profile_spacing', undefined), 'structure.catalog', undefined);
            onReplace(doc, 'wall.construction');
          }}
          hint={secant ? undefined : 'La separación entre pilotes armados y el catálogo de perfiles solo se usan con pilotes secantes.'}
        />
        <NumberField ctx={ctx} path="wall.height" label={labelOf03('wall.height')} unit="m" required />
        {secant ? <NumberField ctx={ctx} path="wall.profile_spacing" label={labelOf03('wall.profile_spacing')} unit="m" required hint="Distancia entre ejes de los pilotes armados." /> : <GoTo03 ctx={ctx} path="wall.profile_spacing" to="wall.construction" />}
      </RootSection>
      <Section id="wa-sec-empotramiento" title="Empotramiento y capacidad de corte" note="El motor no verifica el empotramiento ni usa la capacidad de corte: los usa el puente al talud («Revisar la estabilidad global»).">
        <GoTo03 ctx={ctx} path="wall.embedment" to="wall.embedment.method" always />
        <PickField03
          ctx={ctx}
          path="wall.embedment.method"
          also="wall.embedment"
          label={labelOf03('wall.embedment.method')}
          value={embedded ? 'given' : 'none'}
          options={[
            { value: 'none', label: 'Sin dato: no se verifica' },
            { value: 'given', label: 'Largo dado: no se verifica' },
          ]}
          onPick={(next) => onReplace(setAt03(ctx.doc, 'wall.embedment', { method: next }), 'wall.embedment')}
        />
        {embedded ? <NumberField ctx={ctx} path="wall.embedment.depth" label={labelOf03('wall.embedment.depth')} unit="m" required hint="Largo del muro bajo el sello, dado por el usuario; el puente lo usa en el talud." /> : <GoTo03 ctx={ctx} path="wall.embedment.depth" to="wall.embedment.method" />}
        <NumberField ctx={ctx} path="wall.shear_capacity" label={labelOf03('wall.shear_capacity')} unit="kN/m" hint="Por metro de muro. Solo la usa el puente al talud: el motor la valida y no la usa en el cálculo del muro." />
      </Section>
    </>
  );
}

/** c′ = 0 fijo (la 0.3 es para suelos sin cohesión): un campo de solo lectura con su pista. */
function FixedCohesion({ ctx, path }: { ctx: FormContext; path: string }) {
  const value = valueAt03(ctx.doc, path);
  const wrong = value !== undefined && value !== 0;
  const id = fieldId(path);
  // U-10: el error de la incidencia (`${id}-error-0`) se lee desde el campo, junto con la pista.
  const described = describe03(ctx, path);
  return (
    <div className="wall-field">
      <label htmlFor={id}>
        {labelOf03('ground.strata[].cohesion')}
        <span className="wall-unit"> (kPa)</span>
      </label>
      <input id={id} className="wall-input" readOnly value={wrong ? String(value) : '0'} aria-invalid={described['aria-invalid']} aria-describedby={[`${id}-hint`, described['aria-describedby']].filter(Boolean).join(' ')} />
      <p className="wall-meta" id={`${id}-hint`}>
        Fija en 0: la 0.3 es para suelos sin cohesión (método de la envolvente aparente).
      </p>
      {wrong ? (
        <button type="button" className="gs-btn" onClick={() => ctx.onSet(path, undefined)}>
          Fijar en 0
        </button>
      ) : null}
      <Errors03 ctx={ctx} path={path} />
    </div>
  );
}

/** Suelo: la lista de estratos. */
function SueloStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const rows = Array.isArray(at('anchors.rows')) ? (at('anchors.rows') as unknown[]) : [];
  const byStratum = at('anchors.bond.by_stratum') === true || rows.some((r) => isObj(r) && isObj(r.bond) && r.bond.by_stratum === true);
  const basal = isObj(at('basal'));
  const need = new Set(missingByStep03(ctx.doc).suelo);
  return (
    <RootSection root="ground" title="Estratos" note="De arriba abajo, al menos uno. El primero empieza en 0 m y los demás, en orden creciente. «Subir» y «Bajar» cambian el orden del suelo y dejan cada profundidad en su lugar.">
      <ListEditor03
        ctx={ctx}
        listPath="ground.strata"
        label="Estratos"
        noun={{ name: 'estrato', article: 'el', add: 'Agregar un estrato' }}
        itemTitle={stratumTitle03}
        positionKey="top_depth"
        firstStartsAtZero
        onReplace={onReplace}
        renderItem={(i, c) => {
          const p = `ground.strata[${i}]`;
          return (
            <>
              <TextField ctx={c} path={`${p}.name`} label={labelOf03(`${p}.name`)} hint={`Sin escribir: «estrato ${i + 1}».`} />
              <NumberField ctx={c} path={`${p}.top_depth`} label={labelOf03(`${p}.top_depth`)} unit="m" required hint={i === 0 ? 'El primero empieza en 0.' : 'Mayor que el techo del estrato anterior.'} />
              <NumberField ctx={c} path={`${p}.unit_weight`} label={labelOf03(`${p}.unit_weight`)} unit="kN/m³" required />
              <NumberField
                ctx={c}
                path={`${p}.unit_weight_sat`}
                label={labelOf03(`${p}.unit_weight_sat`)}
                unit="kN/m³"
                required={need.has(`${p}.unit_weight_sat`)}
                hint="Obligatorio donde la napa cruza el estrato dentro de la altura excavada; debe superar el peso unitario del agua."
              />
              <NumberField ctx={c} path={`${p}.friction_angle`} label={labelOf03(`${p}.friction_angle`)} unit="°" required />
              <FixedCohesion ctx={c} path={`${p}.cohesion`} />
              {byStratum ? null : (
                <>
                  <GoTo03 ctx={c} path={`${p}.bond_ultimate_transfer`} to={p} />
                  <GoTo03 ctx={c} path={`${p}.bond_allowed`} to={p} />
                </>
              )}
              {basal ? null : <GoTo03 ctx={c} path={`${p}.undrained_strength`} to={p} />}
              {byStratum ? (
                <>
                  <NumberField ctx={c} path={`${p}.bond_ultimate_transfer`} label={labelOf03(`${p}.bond_ultimate_transfer`)} unit="kN/m" hint="Obligatorio en los estratos que cruza el bulbo (adherencia por estrato)." />
                  <CheckField03
                    ctx={c}
                    path={`${p}.bond_allowed`}
                    label={labelOf03(`${p}.bond_allowed`)}
                    checked={at(`${p}.bond_allowed`) !== false}
                    onChange={(on) => c.onSet(`${p}.bond_allowed`, on)}
                    hint="Sin marcar, el bulbo no toma adherencia en este estrato."
                  />
                </>
              ) : null}
              {basal ? (
                <NumberField
                  ctx={c}
                  path={`${p}.undrained_strength`}
                  label={labelOf03(`${p}.undrained_strength`)}
                  unit="kPa"
                  required={need.has(`${p}.undrained_strength`)}
                  hint="Para la revisión de fondo: obligatoria en los estratos que cruza el mecanismo bajo el sello."
                />
              ) : null}
            </>
          );
        }}
      />
    </RootSection>
  );
}

/** Agua y sobrecarga. */
function AguaStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const water = at('ground.water');
  const level = isObj(water);
  const h = num(at('wall.height'));
  const surcharge = isObj(at('ground.surcharge'));
  const need = new Set(missingByStep03(ctx.doc).agua);
  return (
    <>
      <Section id="wa-sec-agua" title="Agua" note="Agua hidrostática, sin flujo: el empuje neto es constante desde el nivel del agua de la excavación hasta el sello.">
        <PickField03
          ctx={ctx}
          path="ground.water"
          label="Napa"
          value={water === 'none' ? 'none' : level ? 'level' : ''}
          options={[
            { value: 'none', label: 'Sin napa' },
            { value: 'level', label: 'Con napa' },
          ]}
          onPick={(next) => onReplace(setAt03(ctx.doc, 'ground.water', next === 'none' ? 'none' : {}), 'ground.water')}
        />
        {level ? (
          <>
            <NumberField ctx={ctx} path="ground.water.table_depth" label={labelOf03('ground.water.table_depth')} unit="m" required hint={`Con z_w ≥ H${h ? ` (${h} m)` : ''} no hay agua sobre la altura excavada.`} />
            <NumberField
              ctx={ctx}
              path="ground.water.excavation_depth"
              label={labelOf03('ground.water.excavation_depth')}
              unit="m"
              hint={`Sin escribir: por omisión z_e = H${h ? ` = ${h} m` : ''} (excavación agotada). Entre z_w y H.`}
            />
            <NumberField ctx={ctx} path="ground.water.unit_weight" label={labelOf03('ground.water.unit_weight')} unit="kN/m³" hint="Sin escribir: por omisión 9,81 kN/m³." />
          </>
        ) : null}
      </Section>
      <Section id="wa-sec-sobrecarga" title="Sobrecarga" note="Una carga uniforme en la superficie, sobre todo el terreno retenido.">
        <PickField03
          ctx={ctx}
          path="ground.surcharge"
          label="Sobrecarga"
          value={surcharge ? 'uniform' : 'none'}
          options={[
            { value: 'none', label: 'Sin sobrecarga' },
            { value: 'uniform', label: 'Con sobrecarga uniforme' },
          ]}
          onPick={(next) => onReplace(setAt03(ctx.doc, 'ground.surcharge', next === 'none' ? undefined : {}), 'ground.surcharge')}
        />
        {surcharge ? (
          <>
            <NumberField ctx={ctx} path="ground.surcharge.pressure" label={labelOf03('ground.surcharge.pressure')} unit="kPa" required />
            <ModeNumberField03
              ctx={ctx}
              path="ground.surcharge.coefficient"
              label={labelOf03('ground.surcharge.coefficient')}
              modes={[
                { value: 'ka', label: 'ka: coeficiente activo de Rankine de cada estrato' },
                { value: 'k0', label: 'k0: Jaky, 1 − sen φ′, de cada estrato' },
              ]}
              numberLabel="Un número K ≥ 0, en toda la altura"
              required={need.has('ground.surcharge.coefficient')}
              fallback=""
              hint="Obligatorio con q > 0; no tiene valor por omisión."
              onReplace={onReplace}
            />
          </>
        ) : null}
      </Section>
    </>
  );
}

const START = [
  { value: 'plane', label: 'En el plano crítico' },
  { value: 'auto', label: 'En el primer estrato con adherencia' },
];
const MARGIN_AUTO = [{ value: 'auto', label: 'Automático: máx(1,5 m; H/5)' }];

/** El común de un número del documento, en texto para «Usar el común (…)». */
const commonOf = (doc: Doc, path: string, unit: string): string | undefined => {
  const v = valueAt03(doc, path);
  return isNum(v) ? `${dec(v)}${unit}` : undefined;
};

/** Una fila: profundidad y, por campo opcional, «usar el común» o «propio». */
function RowFields({ ctx, onReplace, index }: StepProps & { index: number }) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const p = `anchors.rows[${index}]`;
  const ownBond = isObj(at(`${p}.bond`)) ? (at(`${p}.bond`) as Record<string, unknown>) : {};
  const ownUnbonded = at(`${p}.unbonded`) !== undefined;
  const byStratum = (ownBond.by_stratum ?? at('anchors.bond.by_stratum')) === true;
  const details = Object.keys(ownBond).length > 0 || ownUnbonded || ctx.issues.some((i) => i.path.startsWith(`${p}.bond`) || i.path.startsWith(`${p}.unbonded`));
  const ov = (field: string, label: string, commonPath: string, unit: string) => ({
    ctx,
    path: `${p}.${field}`,
    label,
    commonText: commonOf(ctx.doc, commonPath, unit),
    start: at(commonPath),
    prune: field.includes('.') ? `${p}.${field.split('.')[0]}` : undefined,
    onReplace,
  });
  const numberOverride = (field: string, commonPath: string, unit: string, label: string) => (
    <OverrideField03 key={field} {...ov(field, label, commonPath, unit)}>
      <NumberField ctx={ctx} path={`${p}.${field}`} label={label} unit={unit.trim()} required />
    </OverrideField03>
  );
  return (
    <>
      <NumberField ctx={ctx} path={`${p}.depth`} label={labelOf03(`${p}.depth`)} unit="m" required hint="Entre 0 y H, en orden creciente." />
      {numberOverride('inclination', 'anchors.inclination', '°', labelOf03(`${p}.inclination`))}
      {numberOverride('spacing', 'anchors.spacing', ' m', labelOf03(`${p}.spacing`))}
      <details className="wall-details03 wall-span" open={details || undefined}>
        <summary>Bulbo y tramo libre propios de la fila</summary>
        <div className="wall-grid">
          <OverrideField03
            {...ov('bond.by_stratum', labelOf03(`${p}.bond.by_stratum`), 'anchors.bond.by_stratum', '')}
            commonText={at('anchors.bond.by_stratum') === true ? 'sí' : 'no'}
            start={at('anchors.bond.by_stratum') === true}
          >
            <PickField03
              ctx={ctx}
              path={`${p}.bond.by_stratum`}
              label={labelOf03(`${p}.bond.by_stratum`)}
              value={ownBond.by_stratum === true ? 'yes' : 'no'}
              options={[
                { value: 'no', label: 'No: una transferencia para el bulbo' },
                { value: 'yes', label: 'Sí: la adherencia de cada estrato' },
              ]}
              onPick={(next) => ctx.onSet(`${p}.bond.by_stratum`, next === 'yes')}
            />
          </OverrideField03>
          {byStratum ? (
            <GoTo03 ctx={ctx} path={`${p}.bond.ultimate_transfer`} to={`${p}.bond.by_stratum`} />
          ) : (
            <OverrideField03
              {...ov('bond.ultimate_transfer', labelOf03(`${p}.bond.ultimate_transfer`), 'anchors.bond.ultimate_transfer', ' kN/m')}
              commonText={isObj(at('anchors.bond.ultimate_transfer')) ? 'tabla 6' : commonOf(ctx.doc, 'anchors.bond.ultimate_transfer', ' kN/m')}
              start={at('anchors.bond.ultimate_transfer')}
            >
              <TransferField03 ctx={ctx} path={`${p}.bond.ultimate_transfer`} label={labelOf03(`${p}.bond.ultimate_transfer`)} required onReplace={onReplace} />
            </OverrideField03>
          )}
          {numberOverride('bond.factor_of_safety', 'anchors.bond.factor_of_safety', '', labelOf03(`${p}.bond.factor_of_safety`))}
          {numberOverride('bond.min_length', 'anchors.bond.min_length', ' m', labelOf03(`${p}.bond.min_length`))}
          {numberOverride('bond.max_length', 'anchors.bond.max_length', ' m', labelOf03(`${p}.bond.max_length`))}
          {numberOverride('bond.length_step', 'anchors.bond.length_step', ' m', labelOf03(`${p}.bond.length_step`))}
          <OverrideField03
            {...ov('bond.start', labelOf03(`${p}.bond.start`), 'anchors.bond.start', '')}
            commonText={at('anchors.bond.start') === 'auto' ? 'en el primer estrato con adherencia' : 'en el plano crítico'}
            start={at('anchors.bond.start') ?? 'plane'}
          >
            <PickField03 ctx={ctx} path={`${p}.bond.start`} label={labelOf03(`${p}.bond.start`)} value={typeof ownBond.start === 'string' ? ownBond.start : 'plane'} options={START} onPick={(next) => ctx.onSet(`${p}.bond.start`, next)} />
          </OverrideField03>
          {numberOverride('unbonded.min_length', 'anchors.unbonded.min_length', ' m', labelOf03(`${p}.unbonded.min_length`))}
          <OverrideField03
            {...ov('unbonded.margin', labelOf03(`${p}.unbonded.margin`), 'anchors.unbonded.margin', ' m')}
            commonText={at('anchors.unbonded.margin') === undefined || at('anchors.unbonded.margin') === 'auto' ? 'automático' : commonOf(ctx.doc, 'anchors.unbonded.margin', ' m')}
            start={at('anchors.unbonded.margin')}
          >
            <ModeNumberField03 ctx={ctx} path={`${p}.unbonded.margin`} label={labelOf03(`${p}.unbonded.margin`)} modes={MARGIN_AUTO} numberLabel="Un margen en metros" unit="m" fallback="auto" onReplace={onReplace} />
          </OverrideField03>
        </div>
      </details>
    </>
  );
}

/** Anclajes: lo común y la lista de filas. */
function AnclajesStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const need = new Set(missingByStep03(ctx.doc).anclajes);
  const tendon = at('anchors.tendon.type');
  const byStratum = at('anchors.bond.by_stratum') === true;
  const bar = tendon === 'bar';
  return (
    <>
      <RootSection root="anchors" title="Valores comunes" note="Cada fila usa estos valores, salvo los campos que traiga propios.">
        <NumberField ctx={ctx} path="anchors.inclination" label={labelOf03('anchors.inclination')} unit="°" required={need.has('anchors.inclination')} hint="Bajo la horizontal, entre 0 y 45°. Con θ < 10° el cálculo avisa." />
        <NumberField ctx={ctx} path="anchors.spacing" label={labelOf03('anchors.spacing')} unit="m" required={need.has('anchors.spacing')} hint="Separación horizontal entre anclajes de una fila." />
        <NumberField ctx={ctx} path="anchors.min_cover" label={labelOf03('anchors.min_cover')} unit="m" required />
        <ModeNumberField03
          ctx={ctx}
          path="anchors.plane_phi"
          label={labelOf03('anchors.plane_phi')}
          modes={[
            { value: 'min', label: 'El menor de los estratos retenidos (por omisión)' },
            { value: 'toe', label: 'El del estrato sobre el sello' },
          ]}
          numberLabel="Un ángulo en grados"
          unit="°"
          fallback="min"
          onReplace={onReplace}
        />
      </RootSection>
      <Section id="wa-sec-elemento" title="Elemento de anclaje">
        <PickField03
          ctx={ctx}
          path="anchors.tendon.type"
          label={labelOf03('anchors.tendon.type')}
          value={typeof tendon === 'string' ? tendon : ''}
          options={[
            { value: 'strand', label: 'Torón' },
            { value: 'bar', label: 'Barra' },
          ]}
          onPick={(next) => onReplace(setAt03(setAt03(ctx.doc, 'anchors.tendon.type', next), 'anchors.tendon.strand_smts', next === 'bar' ? undefined : at('anchors.tendon.strand_smts')), 'anchors.tendon.type')}
        />
        {tendon === 'strand' ? <NumberField ctx={ctx} path="anchors.tendon.strand_smts" label={labelOf03('anchors.tendon.strand_smts')} unit="kN" required /> : <GoTo03 ctx={ctx} path="anchors.tendon.strand_smts" to="anchors.tendon.type" />}
      </Section>
      <Section id="wa-sec-bulbo" title="Bulbo" note="Longitud adherida del anclaje.">
        <CheckField03
          ctx={ctx}
          path="anchors.bond.by_stratum"
          label={labelOf03('anchors.bond.by_stratum')}
          checked={byStratum}
          onChange={(on) => onReplace(setAt03(setAt03(ctx.doc, 'anchors.bond.by_stratum', on ? true : undefined), 'anchors.bond.ultimate_transfer', on ? undefined : at('anchors.bond.ultimate_transfer')), 'anchors.bond.by_stratum')}
          hint="Con la casilla marcada, cada estrato trae su q_u (paso Suelo) y no se escribe uno común."
        />
        {byStratum ? <GoTo03 ctx={ctx} path="anchors.bond.ultimate_transfer" to="anchors.bond.by_stratum" /> : <TransferField03 ctx={ctx} path="anchors.bond.ultimate_transfer" label={labelOf03('anchors.bond.ultimate_transfer')} required onReplace={onReplace} />}
        <NumberField ctx={ctx} path="anchors.bond.factor_of_safety" label={labelOf03('anchors.bond.factor_of_safety')} required />
        <NumberField ctx={ctx} path="anchors.bond.min_length" label={labelOf03('anchors.bond.min_length')} unit="m" required />
        <NumberField ctx={ctx} path="anchors.bond.max_length" label={labelOf03('anchors.bond.max_length')} unit="m" required hint="No menor que la mínima." />
        <NumberField ctx={ctx} path="anchors.bond.length_step" label={labelOf03('anchors.bond.length_step')} unit="m" required />
        <PickField03
          ctx={ctx}
          path="anchors.bond.start"
          label={labelOf03('anchors.bond.start')}
          value={at('anchors.bond.start') === 'auto' ? 'auto' : 'plane'}
          options={START}
          onPick={(next) => ctx.onSet('anchors.bond.start', next === 'plane' ? undefined : next)}
        />
        <TextField ctx={ctx} path="anchors.bond.justification" label={labelOf03('anchors.bond.justification')} hint="Se copia a las hipótesis del informe." />
      </Section>
      <Section id="wa-sec-libre" title="Tramo libre">
        <NumberField ctx={ctx} path="anchors.unbonded.min_length" label={labelOf03('anchors.unbonded.min_length')} unit="m" hint={`Sin escribir: por omisión ${bar ? '3,0' : '4,5'} m con ${bar ? 'barra' : 'torón'}.`} />
        <ModeNumberField03
          ctx={ctx}
          path="anchors.unbonded.margin"
          label={labelOf03('anchors.unbonded.margin')}
          modes={MARGIN_AUTO}
          numberLabel="Un margen en metros"
          unit="m"
          fallback="auto"
          onReplace={onReplace}
        />
      </Section>
      <Section id="wa-sec-filas" title="Filas" note="De arriba abajo, al menos una: 0 < z₁ < … < zN < H. Cada campo opcional de la fila usa el común o uno propio. «Subir» y «Bajar» cambian el orden de los ajustes y dejan cada profundidad en su lugar.">
        <ListEditor03
          ctx={ctx}
          listPath="anchors.rows"
          label="Filas de anclajes"
          noun={{ name: 'fila', article: 'la', add: 'Agregar una fila' }}
          itemTitle={(_, i) => rowTitle03(i)}
          positionKey="depth"
          onReplace={onReplace}
          renderItem={(i, c) => <RowFields ctx={c} onReplace={onReplace} index={i} />}
        />
      </Section>
    </>
  );
}

/** Sección: los datos de los perfiles armados; solo con pilotes secantes. */
function SeccionStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const present = isObj(at('structure'));
  const secant = at('wall.construction') === 'secant_pile';
  const catalog = at('structure.catalog');
  const custom = Array.isArray(catalog);
  const remove = (
    <div className="wall-actions wall-span">
      <button type="button" className="gs-btn" onClick={() => onReplace(setAt03(ctx.doc, 'structure', undefined), 'structure')}>
        Quitar la sección
      </button>
      <span className="wall-meta">Sin sección, el cálculo no revisa los perfiles; se puede volver a agregar.</span>
    </div>
  );
  if (!present) {
    return (
      <Section id="wa-sec-seccion" title="Sección" note={secant ? 'Opcional: la revisión de los perfiles armados del muro de pilotes secantes (módulo de sección requerido y perfil que lo cumple).' : undefined}>
        {secant ? (
          <div className="wall-actions wall-span">
            <button type="button" id={fieldId('structure')} className="gs-btn" onClick={() => onReplace(setAt03(ctx.doc, 'structure', {}), 'structure')}>
              Agregar la sección
            </button>
          </div>
        ) : (
          <p className="wall-meta wall-span" id={fieldId('structure')}>
            {typeof at('wall.construction') === 'string'
              ? 'La sección de perfiles armados solo se revisa en un muro de pilotes secantes: con muro pantalla o tablestaca no aplica. Cambie la construcción en el paso Muro si el muro es de pilotes secantes.'
              : 'La sección de perfiles armados solo se revisa en un muro de pilotes secantes. Elija la construcción en el paso Muro.'}
          </p>
        )}
      </Section>
    );
  }
  return (
    <>
      <Section id="wa-sec-seccion" title="Sección" note="Perfiles armados de acero: módulo de sección requerido a partir del momento de diseño por perfil.">
        {secant ? null : (
          <p className="wall-meta wall-span">La sección de perfiles armados solo se revisa en un muro de pilotes secantes: con muro pantalla o tablestaca no aplica y el catálogo no se usa.</p>
        )}
        <GoTo03 ctx={ctx} path="structure" to="structure.steel_yield" always />
        <NumberField ctx={ctx} path="structure.steel_yield" label={labelOf03('structure.steel_yield')} unit="MPa" required />
        <NumberField ctx={ctx} path="structure.allowable_ratio" label={labelOf03('structure.allowable_ratio')} required hint="Mayor que 0 y como máximo 1." />
        {secant ? (
          <PickField03
            ctx={ctx}
            path="structure.catalog"
            label={labelOf03('structure.catalog')}
            value={custom ? 'custom' : 'builtin'}
            options={[
              { value: 'builtin', label: 'Perfiles W integrados (AISC v16.0)' },
              { value: 'custom', label: 'Catálogo propio' },
            ]}
            onPick={(next) => onReplace(setAt03(ctx.doc, 'structure.catalog', next === 'custom' ? [{}] : 'builtin_w_shapes'), 'structure.catalog')}
            hint={custom ? 'Cada perfil con su identificador (único), módulo de sección, altura y ancho del ala.' : 'W16x26, W14x30, W16x31, W18x35 y W18x40.'}
          />
        ) : (
          <GoTo03 ctx={ctx} path="structure.catalog" to="structure.steel_yield" />
        )}
        {remove}
      </Section>
      {secant && custom ? (
        <Section id="wa-sec-catalogo" title="Catálogo propio" note="Al menos un perfil. El motor los ordena por módulo de sección creciente.">
          <ListEditor03
            ctx={ctx}
            listPath="structure.catalog"
            label="Perfiles del catálogo"
            noun={{ name: 'perfil', article: 'el', add: 'Agregar un perfil' }}
            itemTitle={(doc, i) => {
              const id = valueAt03(doc, `structure.catalog[${i}].id`);
              return typeof id === 'string' && id.trim() !== '' ? `Perfil ${i + 1}: ${id.trim()}` : `Perfil ${i + 1}`;
            }}
            onReplace={onReplace}
            renderItem={(i, c) => (
              <>
                <TextField ctx={c} path={`structure.catalog[${i}].id`} label={labelOf03('structure.catalog[].id')} required />
                <NumberField ctx={c} path={`structure.catalog[${i}].section_modulus`} label={labelOf03('structure.catalog[].section_modulus')} unit="cm³" required />
                <NumberField ctx={c} path={`structure.catalog[${i}].depth`} label={labelOf03('structure.catalog[].depth')} unit="mm" required />
                <NumberField ctx={c} path={`structure.catalog[${i}].flange_width`} label={labelOf03('structure.catalog[].flange_width')} unit="mm" required />
              </>
            )}
          />
        </Section>
      ) : null}
    </>
  );
}

const BASAL_METHODS = [
  { value: 'das_chang', label: 'Das y Chang' },
  { value: 'terzaghi', label: 'Terzaghi' },
  { value: 'bjerrum_eide', label: 'Bjerrum y Eide' },
];
const BASAL_CONDITIONS = [
  { value: 'permanent', label: 'Permanente (FS mínimo 2,5)' },
  { value: 'temporary', label: 'Temporal (FS mínimo 1,5)' },
];

/** Fondo: la revisión del levantamiento del fondo de la excavación. */
function FondoStep({ ctx, onReplace }: StepProps) {
  const at = (path: string): unknown => valueAt03(ctx.doc, path);
  const present = isObj(at('basal'));
  const method = typeof at('basal.method') === 'string' ? (at('basal.method') as string) : '';
  const das = method === 'das_chang';
  const withNc = method === 'terzaghi' || method === 'bjerrum_eide';
  const lacking = missingByStep03(ctx.doc).suelo.filter((path) => path.endsWith('.undrained_strength')).map((path) => Number(/\[(\d+)\]/.exec(path)?.[1]) + 1);
  if (!present) {
    return (
      <Section id="wa-sec-fondo" title="Fondo" note="Opcional: la estabilidad del fondo de la excavación por levantamiento, con tensiones totales (GEC 4, 5.8.2.2).">
        <div className="wall-actions wall-span">
          <button type="button" id={fieldId('basal')} className="gs-btn" onClick={() => onReplace(setAt03(ctx.doc, 'basal', {}), 'basal')}>
            Agregar la revisión de fondo
          </button>
        </div>
      </Section>
    );
  }
  return (
    <Section id="wa-sec-fondo" title="Fondo" note="Estabilidad del fondo de la excavación por levantamiento, con tensiones totales: pide la resistencia no drenada de los estratos que cruza el mecanismo (paso Suelo).">
      <GoTo03 ctx={ctx} path="basal" to="basal.method" always />
      <PickField03
        ctx={ctx}
        path="basal.method"
        label={labelOf03('basal.method')}
        value={method}
        options={BASAL_METHODS}
        onPick={(next) => {
          let doc = setAt03(ctx.doc, 'basal.method', next);
          // L solo con Das y Chang; Nc solo con Terzaghi y Bjerrum y Eide (el motor rechaza el otro).
          doc = next === 'das_chang' ? setAt03(doc, 'basal.nc', undefined) : setAt03(doc, 'basal.length', undefined);
          onReplace(doc, 'basal.method');
        }}
      />
      <NumberField ctx={ctx} path="basal.width" label={labelOf03('basal.width')} unit="m" required />
      {das ? <NumberField ctx={ctx} path="basal.length" label={labelOf03('basal.length')} unit="m" hint="No menor que B. Sin escribir: una franja infinita." /> : <GoTo03 ctx={ctx} path="basal.length" to="basal.method" />}
      {withNc ? <NumberField ctx={ctx} path="basal.nc" label={labelOf03('basal.nc')} required hint="Dato del gráfico de Nc: mayor que 0 y como máximo 12." /> : <GoTo03 ctx={ctx} path="basal.nc" to="basal.method" />}
      <NumberField ctx={ctx} path="basal.firm_depth" label={labelOf03('basal.firm_depth')} unit="m" hint="Techo del estrato firme: mayor que H. Sin escribir: no hay estrato firme que limite el mecanismo." />
      <PickField03
        ctx={ctx}
        path="basal.condition"
        label={labelOf03('basal.condition')}
        value={typeof at('basal.condition') === 'string' ? (at('basal.condition') as string) : ''}
        options={BASAL_CONDITIONS}
        onPick={(next) => ctx.onSet('basal.condition', next)}
      />
      {lacking.length > 0 ? (
        <p className="wall-meta wall-span" role="note">
          <Sub text={`Falta la resistencia no drenada c_u en ${lacking.length === 1 ? 'el estrato' : 'los estratos'} ${lacking.join(', ')} (paso Suelo): el mecanismo de fondo ${lacking.length === 1 ? 'lo cruza' : 'los cruza'}.`} />
        </p>
      ) : null}
      <div className="wall-actions wall-span">
        <button type="button" className="gs-btn" onClick={() => onReplace(setAt03(ctx.doc, 'basal', undefined), 'basal')}>
          Quitar la revisión de fondo
        </button>
        <span className="wall-meta">Se puede volver a agregar.</span>
      </div>
    </Section>
  );
}

/** «Ir al campo» dentro del paso: enfoca el control de la ruta (o, si la ruta no tiene control —una lista—, el primero del paso) y lo deja a la vista. */
function goToField(path: string): void {
  if (typeof document === 'undefined') return;
  const target = document.getElementById(fieldId(path)) ?? document.querySelector<HTMLElement>('#ua-side [role="tabpanel"] input:not(:disabled), #ua-side [role="tabpanel"] select:not(:disabled)');
  target?.focus();
  target?.scrollIntoView({ block: 'nearest' });
}

/** El formulario del paso activo, con las incidencias del paso arriba. */
export function Form03({ ctx, onReplace, step }: AnchoredFormProps) {
  const mine = ctx.issues.filter((issue) => stepOfPath03(issue.path) === step);
  return (
    <div className="wall-form">
      {mine.length > 0 ? (
        <div className="wall-error" role="alert">
          <strong>Revise este paso:</strong>
          <ul className="wall-issue-list">
            {mine.map((issue, i) => (
              <li key={i}>
                <button type="button" className="link-button wall-path-link" aria-label={`Ir al campo ${issue.path}`} title="Ir al campo" onClick={() => goToField(issue.path)}>
                  <code>{issue.path}</code>
                </button>
                : <EngineText text={issue.message} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {step === 'muro' ? <MuroStep ctx={ctx} onReplace={onReplace} /> : null}
      {step === 'suelo' ? <SueloStep ctx={ctx} onReplace={onReplace} /> : null}
      {step === 'agua' ? <AguaStep ctx={ctx} onReplace={onReplace} /> : null}
      {step === 'anclajes' ? <AnclajesStep ctx={ctx} onReplace={onReplace} /> : null}
      {step === 'seccion' ? <SeccionStep ctx={ctx} onReplace={onReplace} /> : null}
      {step === 'fondo' ? <FondoStep ctx={ctx} onReplace={onReplace} /> : null}
    </div>
  );
}
