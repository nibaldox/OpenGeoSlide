**Lente C: el ingeniero que firma.** Actúa como un ingeniero geotécnico de minería que usa OpenGeoSlide para firmar el
informe de estabilidad de un talud de rajo, en roca con estratificación y familias de juntas. Usa la web y el CLI con
`examples/rajo_estratificado.ogs.json` y con modelos tuyos del mismo tipo: macizo Hoek-Brown, estratificación
Barton-Bandis que buza hacia fuera del talud, una familia Mohr-Coulomb, agua y sismo.

1. **¿Qué podría inducir a error a quien firma?**
   - las unidades de JCS y de la curva;
   - las dos convenciones de ángulo de las juntas: el buzamiento y su sentido en el marco del modelo, frente a α en el
     marco del deslizamiento;
   - el signo de la moduladora;
   - qué significa A y B, y qué significa «gobierna»;
   - qué FS es el que rige.
2. **¿El informe PDF y el CSV bastan para que un revisor externo reproduzca el cálculo?**
   - ¿Traen los parámetros de cada familia, la ley de cada base, el estado pico o residual, el agua, el sismo, el
     número de dovelas y los avisos?
   - ¿Falta algo que un revisor pediría?
3. **¿Hay resultados que parezcan más confiables de lo que son?**
   - el FS con juntas de escalón (A = B) y 50 dovelas, que varía del orden del 1 % al 2 % según la partición (E18g);
   - Spencer que no converge con Barton-Bandis cerca del pie (E18i);
   - una curva extrapolada;
   - Barton-Bandis en tracción;
   - la residual de un material sin residual.
   - ¿Lo advierten la web, el informe y la ayuda de forma visible, o queda escondido?
4. **La ayuda y la documentación** (`docs/limitaciones.md`, `docs/formato-ogs-json.md`, la Ayuda de la web):
   - ¿son correctas y suficientes para usar las cinco capacidades sin leer el código?
   - Compáralas con lo que hace el motor en tres casos tuyos.
5. **Frente a otros programas.**
   - ¿El modelo de juntas («gobierna la familia más cercana», con el peso t) se parece lo suficiente a *Compound
     Strength* de SLOPE/W y a la anisotropía por juntas de Slide2 como para que un usuario de esos programas lo entienda
     sin sorpresas?
   - ¿Dónde difiere, y lo dice la documentación?
