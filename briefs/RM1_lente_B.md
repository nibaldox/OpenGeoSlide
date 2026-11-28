**Lente B: la web, la propagación de los datos y las salidas.** Ataca `apps/web` contra F8.11, F8.12, E18d a E18j y
`briefs/M1_1_WA_panel.md` y `M1_1_WB_salidas.md`:

1. **La propagación v0.8.** Crea, edita, guarda, abre, deshaz y rehaz cada capacidad nueva: Barton-Bandis, la curva,
   la moduladora, las juntas, la residual y el estado de resistencia.
   - ¿La versión del documento, el JSON guardado, los borradores, la validación local y Diagnósticos quedan coherentes
     con el motor?
   - ¿Un archivo 0.8 con valores en los bordes (JRC 0 y 20, una curva de 2 y de 100 puntos, A = B, 4 familias, `null`
     y un campo desconocido) lo abren igual la web y el motor?
   - ¿La validación local acepta algo que el motor rechaza, o al revés, con otro mensaje?
2. **Unidades.** En imperial, cada campo de esfuerzo nuevo (JCS, los puntos de la curva, las cohesiones de la residual
   y de las juntas) ¿se convierte una sola vez? ¿El FS en imperial es el FS en SI? Cambia de unidades con un borrador
   pendiente.
3. **Las salidas.** La tabla de resultados, el CSV de dovelas, el PDF (rasterízalo con
   `uv run --no-project --with pymupdf` y míralo), el lienzo y el HUD, con juntas, con residual y con los avisos
   nuevos:
   - ¿las bases que el lienzo marca como gobernadas por una junta son las del informe, y con el método que se muestra?
   - ¿las columnas `familia`, `fraccion_roca`, `sigma_n` y `factor` del CSV son correctas y están en la unidad que dice
     el encabezado?
   - ¿un modelo sin campos v0.8 da exactamente el CSV y el PDF de la v0.6.0?
   - ¿algo dice «residual» cuando se calculó el pico, o al revés?
4. **El ejemplo y los casos.**
   - `rajo_estratificado` desde el selector: ¿calcula lo mismo que el CLI?
   - ¿«Casos de verificación» queda sin demostraciones, como pide E18j?
   - ¿Los casos v0.8 nuevos (V100, RocPlane y *Compound* derecho) muestran «Cumple» con su publicado?
5. **Accesibilidad y pantallas.**
   - axe en los paneles nuevos, en claro y en oscuro;
   - el teclado en la tabla de puntos y en las familias de juntas;
   - el gráfico de la curva, ¿tiene una alternativa textual?
   - a 320 × 568 y a 1440 × 900, ¿queda algún control nuevo tapado o cortado?
