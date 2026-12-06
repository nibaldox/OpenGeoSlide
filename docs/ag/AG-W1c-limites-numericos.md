# AG-W1c: límites numéricos y uso de la API

`PoreGridModel::interpolate` y `pressure` devuelven `Result<_, OgsError>`. El consumidor debe propagar
`InvalidModel` y no confundirlo con la política `outside`: una consulta cuyo predicado, interpolación o conversión
no pueda evaluarse devuelve un error con el id de la grilla. Una consulta TIN realmente exterior conserva el valor
`NaN` como centinela acompañado de `inside_hull = false`; no debe utilizarse como presión. TPS evalúa fuera de la
envolvente y corresponde al consumidor aplicar la política declarada.

La normalización de coordenadas usa una potencia de dos; se rechazan diferencias fuera del rango seguro de las
expansiones. Una consulta que al normalizarse resulta subnormal o no finita se rechaza: por ejemplo, `(1e-320, 0.25)`
en el triángulo unidad. No es un diagnóstico de punto exterior. La conversión de unidades de presión también se
comprueba antes de recortar valores negativos, para no transformar un desbordamiento negativo en cero.

El control de residuo TPS detecta algunas matrices singulares o mal condicionadas, pero **un residuo pequeño no
certifica el error hacia adelante de todas las matrices mal condicionadas**. Las comparaciones de las pruebas cubren
los conjuntos y escalas indicados, no todos los datos finitos ni cualquier extrapolación. Una validación independiente
del condicionamiento y más barridos adversariales son necesarios antes de afirmar esa garantía general. El TIN se
construye incrementalmente y localiza consultas por recorrido de triángulos; la solución TPS usa una matriz densa.
Los tiempos de una máquina concreta no son límites de rendimiento ni extrapolan a otras plataformas.

La rama solo implementa la preparación de grillas: el consumidor de presión de la ola paralela aún debe integrar la
nueva firma fallible y propagar el error hasta el resultado de análisis, sin reemplazarlo por `outside`, cero o un
resultado convergido. La ruta de modelos sin grilla se compara por identidad contra el candidato previo.
