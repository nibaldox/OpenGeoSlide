// Arnés del oráculo cSlope 0f07e7a (WASM versionado). Replica runReliabilityCase (cases.ts:269-300):
// VERIFICATION_OPTIONS + c.options; Spencer -> Morgenstern-Price con función constante; Taylor con search:false.
// Uso:  ORACLE_SRC=$TMPDIR/cslope-src node run_oracle.mjs [--out f.json] [--rows 0,3] [--seeds 1,2,3] [--trunc off]
//                                                          [--samples N] [--dump]
//   --seeds   semillas MC (por omisión, la de cada caso: 1)
//   --trunc off  desactiva el truncamiento por omisión de cSlope (min=-1e308, max=1e308 en todas las variables)
//   --samples N  reemplaza samples del caso
//   --dump    incluye el FS de cada muestra MC (ya sin las fallidas)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = process.env.ORACLE_SRC;
if (!SRC) { console.error("falta ORACLE_SRC (checkout de cSlope en 0f07e7a)"); process.exit(2); }
const DIR = join(SRC, "packages/engine/src/wasm/");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : (process.argv[i + 1] ?? true); };
const glue = await import(DIR + "cslope_wasm.js");
glue.initSync({ module: readFileSync(DIR + "cslope_wasm_bg.wasm") });
const cases = JSON.parse(readFileSync(join(HERE, "cases.json"), "utf8"));
const VERIF = { slices: 50, iterations: 1000, refinedIterations: 1000, tolerance: 0.001 };
const only = arg("rows") ? String(arg("rows")).split(",").map(Number) : cases.map((_, i) => i);
const seeds = arg("seeds") ? String(arg("seeds")).split(",").map(Number) : null;
const truncOff = arg("trunc") === "off";
const nOver = arg("samples") ? Number(arg("samples")) : null;
const dump = process.argv.includes("--dump");
const out = [];
for (const i of only) {
  const c = cases[i];
  const options = { ...VERIF, ...c.options };
  if (c.method === "Spencer") Object.assign(options, { method: "Morgenstern-Price", intersliceFunction: "constant" });
  else options.method = c.method;
  const def = glue.to_canonical_slope_definition(c.definition, undefined);
  const vars = c.variables.map((v) => (truncOff ? { ...v, min: -1e308, max: 1e308 } : v));
  const qs = new Set(c.checks.map((k) => k[0]));
  const corr = c.correlations ?? undefined;
  const tays = [...qs].some((q) => q.endsWith("-taylor"));
  const mcs = [...qs].some((q) => q.endsWith("-mc"));
  const row = { idx: i, id: c.id, method: c.method, trunc: truncOff ? "off" : "cslope" };
  if (tays) {
    try {
      const t = glue.analyse_reliability(def, options, vars, { method: "taylor", search: false, correlations: corr }, null);
      row.taylor = { fos: t.fos, sdFOS: t.sdFOS, betaNormal: t.betaNormal, betaLognormal: t.betaLognormal, pfLognormal: t.pfLognormal,
                     terms: t.terms, surface: t.surface };
    } catch (e) { row.taylor_error = String(e).slice(0, 300); }
  }
  if (mcs) {
    row.mc = [];
    for (const s of seeds ?? [c.seed]) {
      const t0 = performance.now();
      const r = glue.analyse_reliability(def, options, vars, { method: "monte-carlo", samples: nOver ?? c.samples, seed: s, correlations: corr }, null);
      row.mc.push({ seed: s, samples: nOver ?? c.samples, ms: performance.now() - t0, fos: r.fos, meanFOS: r.meanFOS, sdFOS: r.sdFOS, cov: r.cov,
                    betaNormal: r.betaNormal, betaLognormal: r.betaLognormal, pfLognormal: r.pfLognormal, pf: r.pf, failed: r.failed,
                    n_valid: r.samples.length, surface: r.surface, fos_samples: dump ? r.samples : undefined });
    }
  }
  const mc0 = row.mc?.[0];
  row.checks = c.checks.map(([q, pub, src, tol]) => ({ q, pub, src, tol,
    value: q === "beta-taylor" ? row.taylor?.betaLognormal : q === "pf-taylor" ? row.taylor?.pfLognormal : q === "beta-mc" ? mc0?.betaLognormal : q === "pf-mc" ? mc0?.pf : null }));
  out.push(row);
}
const f = arg("out", "oraculo_out.json");
writeFileSync(f, JSON.stringify(out, null, 1));
console.log("ok", out.length, "->", f);
