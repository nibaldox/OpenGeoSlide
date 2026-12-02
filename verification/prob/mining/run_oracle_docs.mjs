// Oráculo cSlope 0f07e7a (WASM versionado) para documentos propios: la misma llamada que `docs/m2/contrato/c2/oraculo/run_oracle.mjs`
// (`analyse_reliability`), pero sobre peticiones de un JSON en lugar de `cases.json`.
// Uso:  ORACLE_SRC=$TMPDIR/cslope-src node run_oracle_docs.mjs <peticiones.json> <salida.json>
// Cada petición: {id, definition, options, variables, correlations, taylor: bool, mc: {samples, seeds: [..]} | null, dump: bool}.
// Taylor corre con `search: false` (la superficie del documento es fija); Monte Carlo con la semilla dada; `dump` incluye el FS de cada muestra.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const SRC = process.env.ORACLE_SRC;
if (!SRC) { console.error("falta ORACLE_SRC (checkout de cSlope en 0f07e7a)"); process.exit(2); }
const [, , inFile, outFile] = process.argv;
if (!inFile || !outFile) { console.error("uso: node run_oracle_docs.mjs <peticiones.json> <salida.json>"); process.exit(2); }
const DIR = join(SRC, "packages/engine/src/wasm/");
const glue = await import(DIR + "cslope_wasm.js");
glue.initSync({ module: readFileSync(DIR + "cslope_wasm_bg.wasm") });
const reqs = JSON.parse(readFileSync(inFile, "utf8"));
const out = [];
for (const r of reqs) {
  const def = glue.to_canonical_slope_definition(r.definition, undefined);
  const corr = r.correlations && r.correlations.length ? r.correlations : undefined;
  const row = { id: r.id };
  if (r.taylor) {
    try {
      const t = glue.analyse_reliability(def, r.options, r.variables, { method: "taylor", search: false, correlations: corr }, null);
      row.taylor = { fos: t.fos, sdFOS: t.sdFOS, betaNormal: t.betaNormal, betaLognormal: t.betaLognormal, pfLognormal: t.pfLognormal, terms: t.terms };
    } catch (e) { row.taylor_error = String(e).slice(0, 300); }
  }
  if (r.mc) {
    row.mc = [];
    for (const seed of r.mc.seeds) {
      const t = glue.analyse_reliability(def, r.options, r.variables, { method: "monte-carlo", samples: r.mc.samples, seed, correlations: corr }, null);
      row.mc.push({ seed, samples: r.mc.samples, meanFOS: t.meanFOS, sdFOS: t.sdFOS, betaNormal: t.betaNormal, betaLognormal: t.betaLognormal,
                    pfLognormal: t.pfLognormal, pf: t.pf, failed: t.failed, n_valid: t.samples.length, fos_samples: r.dump ? t.samples : undefined });
    }
  }
  out.push(row);
}
writeFileSync(outFile, JSON.stringify(out));
console.log("ok", out.length, "->", outFile);
