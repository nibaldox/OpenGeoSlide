**Lente A: motor, formato y matemática.** Ataca `crates/ogs-core` (`joints.rs`, `nonlinear.rs`, `strength.rs`,
`strength_loop.rs`, `model.rs`, `report.rs` y la validación) contra F8.1 a F8.10 y E18a a E18k:

1. **Corrección del FS.** ¿Puede alguna de las leyes nuevas entregar un FS mayor que el real, el error no
   conservador? Construye contraejemplos y evalúa cada uno en cSlope en superficie fija, para el círculo y la
   polilínea:
   - Barton-Bandis cerca de JCS, en el tope de 70° y con σ′n ≤ 0;
   - una curva que baja, que tiene un quiebre en σ′n = 0 o que se extrapola;
   - una moduladora con α en los extremos de la tabla y con `slope.direction` `left_to_right`;
   - juntas con δ en el borde exacto de la ventana, dos familias empatadas, una junta Barton-Bandis sobre Hoek-Brown y
     t entre 0 y 1;
   - la residual con `strength_state` y sin él.

   Combínalos con agua (`ru`, piezométrica, embalse), sismo `kh` y `kv`, una grieta de tracción con profundidad fija,
   refuerzos y una base sobre un contacto (E16ac).
2. **El lazo de σ′n.**
   - ¿Converge, y a qué? ¿Hay oscilaciones, o un caso que agote las pasadas y devuelva `converged`?
   - ¿El promedio de tangentes entre pasadas puede fijar un punto que no es solución?
   - ¿Los avisos `nonlinear_tension`, `shear_normal_extrapolated` y `nonlinear_not_converged` salen cuando
     corresponde, y nunca cuando no?
   - ¿Spencer, Morgenstern-Price y los Janbu tratan igual las bases con ley no lineal?
   - Ataca E18i: ¿la falla de Spencer en M1-BB-02 puede, en otra geometría, convertirse en una raíz admisible
     equivocada, en vez de una falla explícita?
3. **Simetría e identidad.**
   - ¿El espejo de un modelo con juntas o con moduladora da el mismo FS, según las reglas de F8.4 y F8.5 (la
     moduladora no se refleja; el sentido de la junta sí)?
   - ¿Un documento v0.1 a v0.7, o uno 0.8 sin campos nuevos, cambia su salida en algún byte? Corre
     `verification/tools/identity_vs_baseline.py` contra `{BASE}`.
   - ¿Son iguales las salidas con y sin `--features parallel`?
4. **Formato y rechazos.**
   - El esquema `schema/ogs-0.8.schema.json` frente al motor: los rangos, `null`, los campos desconocidos, la versión
     mínima, el orden de los rechazos de E18b y el texto exacto de los mensajes.
   - Las combinaciones prohibidas de F8.7: juntas sobre `undrained`, moduladora sobre Hoek-Brown, la residual sin pico y
     4 o más familias.
   - Archivos hostiles: 100 000 puntos en la curva, números en el límite de f64 y ventanas con A > B.
5. **La medición.**
   - ¿`verification/differential/` y `test_m1.py` miden lo que dicen?
   - Busca compuertas que pasen por construcción: el retenido de `hold.json`, el criterio de un lado de *Compound*,
     las 200 dovelas de E18g y la malla 60 de CUR-02, que movió el oráculo de 1,10989 a 1,11726.
   - ¿El conversor a cSlope cambia la física de algún modelo de la batería?
