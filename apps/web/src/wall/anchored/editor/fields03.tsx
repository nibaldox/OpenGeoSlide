// Piezas de campo del formulario 0.3 que no están en el núcleo (`formFields.tsx` da NumberField, TextField, SelectField y Section, y se reutilizan): un selector con
// un valor derivado del documento, una casilla, el campo «número o modo» (K de la sobrecarga, φ′ del plano, margen), la transferencia (número o tabla 6) y
// el «usar el común | propio» de los campos opcionales de una fila. Solo pintan: la lógica del documento está en `lists03.ts`, `missing03.ts` y `validate03.ts`.

import { useId, useState, type ReactNode } from 'react';
import type { Doc, Issue } from '../../form';
import { fieldId, NumberField, type FormContext, type Option } from '../../formFields';
import { Sub } from '../../labels';
import { EngineText } from '../engineText';
import { setAt03 } from './lists03';
import { valueAt03 } from './validate03';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Las incidencias de una ruta. */
export const issuesAt03 = (issues: readonly Issue[], path: string): Issue[] => issues.filter((i) => i.path === path);

/** Los mensajes de las incidencias de `path` bajo un control (ids `<campo>-error-<n>`). */
export function Errors03({ ctx, path }: { ctx: FormContext; path: string }) {
  return (
    <>
      {issuesAt03(ctx.issues, path).map((issue, i) => (
        <p key={i} className="wall-issue" id={`${fieldId(path)}-error-${i}`}>
          <EngineText text={issue.message} />
        </p>
      ))}
    </>
  );
}

/** `aria-invalid` y `aria-describedby` de un control con incidencias en `path` (y en las rutas que `also` agrega, si el control responde por ellas). */
export function describe03(ctx: FormContext, path: string, ...also: string[]): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  const withIssues = [path, ...also].filter((p) => issuesAt03(ctx.issues, p).length > 0);
  return withIssues.length > 0 ? { 'aria-invalid': true, 'aria-describedby': withIssues.map((p) => `${fieldId(p)}-error-0`).join(' ') } : {};
}

/**
 * Destino de «Ir al campo» de una ruta que no tiene control a la vista (U-07): el campo está oculto por su condición (`wall.profile_spacing` con muro pantalla, `basal.nc` con
 * Das y Chang…) o la ruta es otro nombre del control (`wall.embedment`). `WallApp` enfoca `document.getElementById(fieldId(ruta))`: este elemento recibe el foco y lo pasa al
 * control que gobierna la condición (`to`). Sin `always`, solo existe mientras el documento tenga una incidencia en `path` (un campo oculto sin error no lo necesita).
 */
export function GoTo03({ ctx, path, to, always }: { ctx: FormContext; path: string; to: string; always?: boolean }) {
  if (!always && issuesAt03(ctx.issues, path).length === 0) return null;
  const target = fieldId(to);
  return (
    <span
      id={fieldId(path)}
      className="visually-hidden"
      tabIndex={-1}
      data-goto-field={target}
      onFocus={() => {
        if (typeof document !== 'undefined') document.getElementById(target)?.focus();
      }}
    />
  );
}

export interface PickProps {
  ctx: FormContext;
  /** Ruta del documento a la que lleva «Ir al campo» (el id del control es el de esa ruta, salvo `id`). */
  path: string;
  label: string;
  value: string;
  options: readonly Option[];
  onPick: (value: string) => void;
  hint?: string;
  /** Id del control si no es el de la ruta. */
  id?: string;
  unit?: string;
  /** Sin las incidencias de la ruta (las muestra otro control de la misma ruta). */
  quiet?: boolean;
  /** Otras rutas cuyas incidencias son de este control (`wall.embedment` y `wall.embedment.method`): también se muestran y lo describen. */
  also?: string;
}

/** Selector cuyo valor sale del documento por una regla (modo del agua, método del fondo…). Sin valor, muestra «Sin valor» (deshabilitado). */
export function PickField03({ ctx, path, label, value, options, onPick, hint, id, unit, quiet, also }: PickProps) {
  const own = id ?? fieldId(path);
  const known = options.some((o) => o.value === value);
  return (
    <div className="wall-field">
      <label htmlFor={own}>
        <Sub text={label} />
        {unit ? <span className="wall-unit"> ({unit})</span> : null}
      </label>
      <select id={own} className="wall-input" value={value} onChange={(e) => onPick(e.target.value)} {...(quiet ? {} : describe03(ctx, path, ...(also ? [also] : [])))}>
        {known ? null : (
          <option value={value} disabled>
            {value === '' ? 'Sin valor' : `${value} (no admitido)`}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint ? (
        <p className="wall-meta">
          <Sub text={hint} />
        </p>
      ) : null}
      {quiet ? null : <Errors03 ctx={ctx} path={path} />}
      {quiet || !also ? null : <Errors03 ctx={ctx} path={also} />}
    </div>
  );
}

/** Una casilla con su rótulo, una nota y las incidencias de su ruta. */
export function CheckField03({ ctx, path, label, checked, onChange, hint }: { ctx: FormContext; path: string; label: string; checked: boolean; onChange: (on: boolean) => void; hint?: string }) {
  const id = fieldId(path);
  return (
    <div className="wall-field wall-check-field">
      <label className="wall-check" htmlFor={id}>
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} {...describe03(ctx, path)} />
        <Sub text={label} />
      </label>
      {hint ? (
        <p className="wall-meta">
          <Sub text={hint} />
        </p>
      ) : null}
      <Errors03 ctx={ctx} path={path} />
    </div>
  );
}

export interface ModeNumberProps {
  ctx: FormContext;
  path: string;
  label: string;
  /** Los modos que no son un número («ka», «k0»; «min», «toe»; «auto»). */
  modes: readonly Option[];
  /** Rótulo de la opción «un número» y su unidad. */
  numberLabel: string;
  unit?: string;
  hint?: string;
  required?: boolean;
  /** Modo cuando el campo no está en el documento (la omisión del contrato), o `''` si no tiene. */
  fallback: string;
  onReplace: (doc: Doc, key?: string) => void;
}

/** Un campo que vale un modo (texto) o un número: el selector lleva el id de la ruta y, en modo número, el campo numérico lo toma. */
export function ModeNumberField03({ ctx, path, label, modes, numberLabel, unit, hint, required, fallback, onReplace }: ModeNumberProps) {
  const value = valueAt03(ctx.doc, path);
  const [forced, setForced] = useState(false);
  const numeric = forced || isNum(value);
  const mode = numeric ? 'number' : typeof value === 'string' ? value : fallback;
  const pick = (next: string): void => {
    setForced(next === 'number');
    onReplace(setAt03(ctx.doc, path, next === 'number' ? undefined : next), path);
  };
  return (
    <>
      <PickField03
        ctx={ctx}
        path={path}
        label={label}
        value={mode}
        options={[...modes, { value: 'number', label: numberLabel }]}
        onPick={pick}
        hint={numeric ? undefined : hint}
        id={numeric ? `${fieldId(path)}-mode` : undefined}
        quiet={numeric}
      />
      {numeric ? <NumberField ctx={ctx} path={path} label={numberLabel} unit={unit} hint={hint} required={required} /> : null}
    </>
  );
}

const TABLE6_SOILS: readonly Option[] = [
  { value: 'sand_and_gravel', label: 'Arena y grava' },
  { value: 'sand', label: 'Arena' },
  { value: 'sand_and_silt', label: 'Arena y limo' },
  { value: 'silt_clay_low_plasticity', label: 'Limo o arcilla de baja plasticidad' },
];
const SAND_DENSITIES: readonly Option[] = [
  { value: 'loose', label: 'Suelta (N 4 a 10)' },
  { value: 'medium_dense', label: 'Media (N 11 a 30)' },
  { value: 'dense', label: 'Densa (N 31 a 50)' },
];
const CLAY_DENSITIES: readonly Option[] = [
  { value: 'stiff', label: 'Firme (N 10 a 20)' },
  { value: 'hard', label: 'Dura (N 21 a 40)' },
];

/** `ultimate_transfer`: un número en kN/m o una fila de la tabla 6 de FHWA-IF-99-015 (suelo, densidad y N del SPT opcional). */
export function TransferField03({ ctx, path, label, required, onReplace }: { ctx: FormContext; path: string; label: string; required?: boolean; onReplace: (doc: Doc, key?: string) => void }) {
  const value = valueAt03(ctx.doc, path);
  const table = isObj(value);
  const soil = table && typeof value.soil === 'string' ? value.soil : '';
  const densities = soil === '' ? [] : soil === 'silt_clay_low_plasticity' ? CLAY_DENSITIES : SAND_DENSITIES;
  return (
    <>
      <PickField03
        ctx={ctx}
        path={path}
        label={label}
        value={table ? 'table' : 'number'}
        options={[
          { value: 'number', label: 'Un valor en kN/m' },
          { value: 'table', label: 'Tabla 6 de FHWA-IF-99-015 (GEC 4)' },
        ]}
        onPick={(mode) => onReplace(setAt03(ctx.doc, path, mode === 'table' ? { table: 'fhwa_table_6' } : undefined), path)}
        id={table ? fieldId(path) : `${fieldId(path)}-mode`} // con la tabla 6 no hay campo numérico: el selector del modo lleva el id de la ruta (MB3-E14 C1-5)
        quiet
      />
      {table ? (
        <>
          <PickField03
            ctx={ctx}
            path={`${path}.soil`}
            label="Tipo de suelo (tabla 6)"
            value={soil}
            options={TABLE6_SOILS}
            onPick={(next) => onReplace(setAt03(setAt03(ctx.doc, `${path}.soil`, next), `${path}.density`, undefined), `${path}.soil`)}
          />
          <PickField03
            ctx={ctx}
            path={`${path}.density`}
            label="Densidad o consistencia (tabla 6)"
            value={typeof value.density === 'string' ? value.density : ''}
            options={densities}
            onPick={(next) => ctx.onSet(`${path}.density`, next)}
          />
          <NumberField ctx={ctx} path={`${path}.spt_n`} label="N del SPT corregido (opcional)" integer hint="Solo se compara con el rango de la tabla." />
          <Errors03 ctx={ctx} path={path} />
        </>
      ) : (
        <NumberField ctx={ctx} path={path} label={label} unit="kN/m" required={required} />
      )}
    </>
  );
}

export interface OverrideProps {
  ctx: FormContext;
  /** Ruta propia del campo en la fila (`anchors.rows[1].bond.min_length`). */
  path: string;
  label: string;
  /** Lo que vale el común, en texto (`15°`), o `undefined` si no hay. */
  commonText?: string;
  /** Valor con que empieza «propio» (el común), o `undefined`. */
  start?: unknown;
  /** El objeto de la fila que se quita si queda vacío al volver al común (`anchors.rows[1].bond`). */
  prune?: string;
  onReplace: (doc: Doc, key?: string) => void;
  children: ReactNode;
}

/** Un campo opcional de una fila: «Usar el común» o «Propio». En «propio» muestra el control del campo (`children`). */
export function OverrideField03({ ctx, path, label, commonText, start, prune, onReplace, children }: OverrideProps) {
  const value = valueAt03(ctx.doc, path);
  const [forced, setForced] = useState(false);
  const group = useId();
  const own = forced || (value !== undefined && value !== null);
  const common = (): void => {
    setForced(false);
    let next = setAt03(ctx.doc, path, undefined);
    if (prune !== undefined) {
      const holder = valueAt03(next, prune);
      if (isObj(holder) && Object.keys(holder).length === 0) next = setAt03(next, prune, undefined);
    }
    onReplace(next, path);
  };
  const mine = (): void => {
    setForced(true);
    if (start !== undefined) onReplace(setAt03(ctx.doc, path, start), path);
  };
  return (
    <fieldset className="wall-fieldset wall-override">
      <legend>
        <Sub text={label} />
      </legend>
      <div className="wall-override-modes">
        <label className="wall-check">
          <input type="radio" name={group} id={own ? undefined : fieldId(path)} checked={!own} onChange={common} />
          {`Usar el común${commonText ? ` (${commonText})` : ''}`}
        </label>
        <label className="wall-check">
          <input type="radio" name={group} checked={own} onChange={mine} />
          Propio
        </label>
      </div>
      {own ? children : null}
    </fieldset>
  );
}
