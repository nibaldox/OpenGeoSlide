# Casos de verificación v0.9: confiabilidad (M2)

Generado por `build_cases.py` y `mining/build_mining.py`. No editar a mano.
Fuente de las filas y del oráculo: cSlope (MIT License, Copyright (c) 2026 Zilan Ciftci), https://github.com/ZilanCiftci/cslope, entradas de `reliability` en el commit `0f07e7a`.

Casos: **33** (filas de cSlope: **26**; modelos de minería: **7**), con **120** checks (vinculantes: **98**; informativos: **22**).

Checks por método: Bishop / Spencer / Morgenstern-Price / Janbu simplificado / Janbu corregido.

| id | título | confiabilidad | checks (B/S/MP/JS/JC) | criterios | versión |
|---|---|---|---|---|---|
| MIN-botadero-mc | Botadero Mohr-Coulomb con c y φ correlacionados (batería probabilística M2) · monte_carlo | monte_carlo | 3 / 3 / 0 / 0 / 0 | identity, oracle_mc | 0.9 |
| MIN-botadero-taylor | Botadero Mohr-Coulomb con c y φ correlacionados (batería probabilística M2) · taylor | taylor | 3 / 3 / 0 / 0 / 0 | identity, oracle_taylor | 0.9 |
| MIN-rajo-mc | Rajo con macizo Hoek-Brown, napa y kh (batería probabilística M2) · monte_carlo | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc | 0.9 |
| MIN-rajo-napa-kh-lhs | Rajo con macizo Hoek-Brown: la napa y kh como variables (solo identidad con ref_prob.py) · latin_hypercube | latin_hypercube | 1 / 1 / 0 / 0 / 0 | identity | 0.9 |
| MIN-rajo-taylor | Rajo con macizo Hoek-Brown, napa y kh (batería probabilística M2) · taylor | taylor | 3 / 0 / 0 / 0 / 0 | identity, oracle_taylor | 0.9 |
| MIN-relave-mc | Relave con Su y gradiente de Su (batería probabilística M2) · monte_carlo | monte_carlo | 3 / 3 / 0 / 0 / 0 | identity, oracle_mc | 0.9 |
| MIN-relave-taylor | Relave con Su y gradiente de Su (batería probabilística M2) · taylor | taylor | 3 / 3 / 0 / 0 / 0 | identity, oracle_taylor | 0.9 |
| V021a-beta-mc-00 | Congress Street cut, probabilistic (tangent to clay 2) (beta-mc) · Bishop, superficie c-22.151_20.872_30.012, fuente s2 | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V021a-pf-mc-00 | Congress Street cut, probabilistic (tangent to clay 2) (pf-mc) · Bishop, superficie c-22.151_20.872_30.012, fuente s2 | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V021a-pf-mc-15 | Chowdhury & Xu (1995) example 1, probability of failure (pf-mc) · Morgenstern-Price, superficie c-22.188_20.908_30.049, fuente sw | monte_carlo | 0 / 0 / 3 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V021b-beta-mc-01 | Congress Street cut, probabilistic (tangent to clay 3) (beta-mc) · Bishop, superficie c-19.814_20.872_33.062, fuente s2 | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V021b-pf-mc-01 | Congress Street cut, probabilistic (tangent to clay 3) (pf-mc) · Bishop, superficie c-19.814_20.872_33.062, fuente s2 | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022a-beta-mc-02 | Embankment on soft clay, probabilistic (tangent to the interface) (beta-mc) · Bishop, superficie c37.369_42.429_27.429, fuente s2+pD | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022a-beta-taylor-02 | Embankment on soft clay, probabilistic (tangent to the interface) (beta-taylor) · Bishop, superficie c37.369_42.429_27.429, fuente pD | taylor | 3 / 0 / 0 / 0 / 0 | identity, oracle_taylor, programs | 0.9 |
| V022a-pf-mc-02 | Embankment on soft clay, probabilistic (tangent to the interface) (pf-mc) · Bishop, superficie c37.369_42.429_27.429, fuente s2+pD | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022a-pf-mc-16 | Chowdhury & Xu (1995) example 5, probability of failure (pf-mc) · Morgenstern-Price, superficie c37.396_41.99_26.99, fuente sw | monte_carlo | 0 / 0 / 3 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022b-beta-mc-03 | Embankment on soft clay, probabilistic (tangent to the clay base) (beta-mc) · Bishop, superficie c40.256_29.437_24.437, fuente s2+pD | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022b-beta-taylor-03 | Embankment on soft clay, probabilistic (tangent to the clay base) (beta-taylor) · Bishop, superficie c40.256_29.437_24.437, fuente pD | taylor | 3 / 0 / 0 / 0 / 0 | identity, oracle_taylor, programs | 0.9 |
| V022b-pf-mc-03 | Embankment on soft clay, probabilistic (tangent to the clay base) (pf-mc) · Bishop, superficie c40.256_29.437_24.437, fuente s2+pD | monte_carlo | 3 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V022b-pf-mc-17 | Chowdhury & Xu (1995) example 5, probability of failure (pf-mc) · Morgenstern-Price, superficie c40.313_28.685_23.685, fuente sw | monte_carlo | 0 / 0 / 3 / 0 / 0 | identity, oracle_mc, programs | 0.9 |
| V023-beta-taylor-05 | LASH terminal trench, Duncan's Taylor series example (beta-taylor) · Spencer, superficie c-2.00833_125.03841_167.5129, fuente dun | taylor | 0 / 3 / 0 / 0 / 0 | identity, oracle_taylor, published | 0.9 |
| V023-pf-taylor-05 | LASH terminal trench, Duncan's Taylor series example (pf-taylor) · Spencer, superficie c-2.00833_125.03841_167.5129, fuente dun | taylor | 0 / 4 / 0 / 0 / 0 | identity, oracle_taylor, published | 0.9 |
| V060b-beta-taylor-04 | Cannon Dam end of construction (Hassan & Wolff), reliability on the minimum-β circle (beta-taylor) · Bishop, superficie c340.248_283.967_125.967, fuente pD | taylor | 3 / 0 / 0 / 0 / 0 | identity, oracle_taylor, programs | 0.9 |
| V062a-beta-mc-06 | Clarence Cannon Dam, surface 7A (beta-mc) · Bishop, superficie c320.175_313.336_167.989, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062b-beta-mc-07 | Clarence Cannon Dam, surface 7B (beta-mc) · Bishop, superficie c295.235_277.589_121.291, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062c-beta-mc-08 | Clarence Cannon Dam, surface 7C (beta-mc) · Bishop, superficie c303.683_310.206_154.278, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062d-beta-mc-09 | Clarence Cannon Dam, surface 7D (beta-mc) · Bishop, superficie c322.152_310.206_164.846, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062e-beta-mc-10 | Clarence Cannon Dam, surface 7E (beta-mc) · Bishop, superficie c327.693_324.018_176.855, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062f-beta-mc-11 | Clarence Cannon Dam, surface 8B (beta-mc) · Bishop, superficie c304.239_307.858_152.547, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062g-beta-mc-12 | Clarence Cannon Dam, surface 8F (beta-mc) · Bishop, superficie c313.114_304.784_144.416, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062h-beta-mc-13 | Clarence Cannon Dam, surface 8G (beta-mc) · Bishop, superficie c314.856_305.604_139.848, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V062i-beta-mc-14 | Clarence Cannon Dam, surface 8H (beta-mc) · Bishop, superficie c316.198_305.604_135.067, fuente s2 | monte_carlo | 4 / 0 / 0 / 0 / 0 | identity, oracle_mc, programs, ref_f92 | 0.9 |
| V101-beta-taylor-18 | Li & Lumb (1987) homogeneous slope, reliability index on the critical circle (beta-taylor) · Bishop, superficie arco41, fuente hw | taylor | 3 / 0 / 0 / 0 / 0 | identity, oracle_taylor, published | 0.9 |

Criterios (`criteria.py`, E19a.7): `identity` (contra `ref_prob.py`, vinculante), `oracle_taylor` (0,5 % relativo), `oracle_mc`
(media de 20 semillas, `max(tol_caso, 3·SE_dif)`), `programs` (rango de los programas comerciales), `ref_f92` (V062) y `published`.
