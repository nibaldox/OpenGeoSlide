// Esquema de un caso de verificación de muro (MB-E28): lo que comprueba la prueba en Node de cada JSON de
// `verification/wall/cases/`, y lo que protege a la vista de un caso mal formado. Devuelve los problemas; vacío si es válido.

const CASE_KEYS = ['id', 'title', 'document', 'source', 'source_note', 'checks', 'excluded'];
const CASE_ALLOWED = [...CASE_KEYS, 'excluded_note'];
const CHECK_REQUIRED = ['id', 'label', 'unit', 'path', 'published', 'tolerance', 'published_by'];
const CHECK_KEYS = [...CHECK_REQUIRED, 'note'];
const EXCLUDED_REQUIRED = ['id', 'label', 'unit', 'reason'];
const EXCLUDED_KEYS = [...EXCLUDED_REQUIRED, 'published'];
const PATH = /^[A-Za-z_][A-Za-z_0-9]*(\[\d+\]|\[[A-Za-z_]+=[^\]]+\])*(\.[A-Za-z_][A-Za-z_0-9]*(\[\d+\]|\[[A-Za-z_]+=[^\]]+\])*)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function keysOf(where: string, obj: Record<string, unknown>, required: string[], allowed: string[], out: string[]) {
  for (const k of required) if (!(k in obj)) out.push(`${where}: falta «${k}»`);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) out.push(`${where}: campo desconocido «${k}»`);
}

export function validateWallCase(data: unknown): string[] {
  const out: string[] = [];
  if (!isObject(data)) return ['el caso no es un objeto'];
  keysOf('caso', data, CASE_KEYS, CASE_ALLOWED, out);
  if ('excluded_note' in data && !isText(data.excluded_note)) out.push('caso: «excluded_note» debe ser un texto no vacío');
  for (const k of ['id', 'title', 'document', 'source', 'source_note'] as const) if (k in data && !isText(data[k])) out.push(`caso: «${k}» debe ser un texto no vacío`);
  if (isText(data.document) && !/^apps\/web\/src\/wall\/examples\/[^/]+\.ogw\.json$/.test(data.document)) {
    out.push('caso: «document» debe ser una ruta de apps/web/src/wall/examples/*.ogw.json');
  }
  const ids = new Set<string>();
  if (!Array.isArray(data.checks) || data.checks.length === 0) out.push('caso: «checks» debe ser una lista con al menos un check');
  else {
    data.checks.forEach((c: unknown, i: number) => {
      const where = `checks[${i}]`;
      if (!isObject(c)) return void out.push(`${where}: no es un objeto`);
      keysOf(where, c, CHECK_REQUIRED, CHECK_KEYS, out);
      for (const k of ['id', 'label', 'path', 'published_by'] as const) if (k in c && !isText(c[k])) out.push(`${where}: «${k}» debe ser un texto no vacío`);
      if ('unit' in c && typeof c.unit !== 'string') out.push(`${where}: «unit» debe ser un texto`);
      if ('note' in c && !isText(c.note)) out.push(`${where}: «note» debe ser un texto no vacío`);
      if ('path' in c && isText(c.path) && !PATH.test(c.path)) out.push(`${where}: «path» no tiene la forma de una ruta (${c.path})`);
      if ('published' in c && !(typeof c.published === 'number' && Number.isFinite(c.published) && c.published > 0)) out.push(`${where}: «published» debe ser un número positivo`);
      if ('tolerance' in c && !(typeof c.tolerance === 'number' && c.tolerance > 0 && c.tolerance < 1)) out.push(`${where}: «tolerance» debe ser una fracción entre 0 y 1`);
      if (isText(c.id)) {
        if (ids.has(c.id)) out.push(`${where}: «id» repetido (${c.id})`);
        ids.add(c.id);
      }
    });
  }
  if (!Array.isArray(data.excluded)) out.push('caso: «excluded» debe ser una lista');
  else {
    data.excluded.forEach((e: unknown, i: number) => {
      const where = `excluded[${i}]`;
      if (!isObject(e)) return void out.push(`${where}: no es un objeto`);
      keysOf(where, e, EXCLUDED_REQUIRED, EXCLUDED_KEYS, out);
      for (const k of ['id', 'label', 'reason'] as const) if (k in e && !isText(e[k])) out.push(`${where}: «${k}» debe ser un texto no vacío`);
      if ('unit' in e && typeof e.unit !== 'string') out.push(`${where}: «unit» debe ser un texto`);
      if ('published' in e && !(typeof e.published === 'number' && Number.isFinite(e.published))) out.push(`${where}: «published» debe ser un número`);
      if (isText(e.id) && ids.has(e.id)) out.push(`${where}: «id» ya es un check (${e.id})`);
    });
  }
  return out;
}
