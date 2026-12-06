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

El control del sistema TPS comprueba las filas de nodos y las tres restricciones `Pᵀw = 0`, con tolerancia de
residuo `1e-9` respecto a la magnitud de los datos (con piso 1). La spline usa una traslación y una escala uniforme
por potencia de dos según la extensión de los puntos, para no condicionar el núcleo por la distancia al origen.
Este control detecta algunas matrices singulares o mal condicionadas, pero **un residuo pequeño no
certifica el error hacia adelante de todas las matrices mal condicionadas**. Para los seis nodos cercanos del
contramodelo E20e F04, antes del cambio la salida Rust en `(2.5, 2.5)` era `-3001.8972748993483`, mientras
`Decimal.from_float` a 100 dígitos da `-3001.9639730941094`; la nueva construcción rechaza ese sistema. El oráculo
reproducible es `verification/tools/check_ag_w1c_tps_decimal.py`. Las comparaciones de las pruebas cubren
los conjuntos y escalas indicados, no todos los datos finitos ni cualquier extrapolación. Una validación independiente
del condicionamiento y más barridos adversariales son necesarios antes de afirmar esa garantía general. El TIN se
construye incrementalmente y localiza consultas por recorrido de triángulos; la solución TPS usa una matriz densa.
Los tiempos de una máquina concreta no son límites de rendimiento ni extrapolan a otras plataformas.

La rama solo implementa la preparación de grillas: el consumidor de presión de la ola paralela aún debe integrar la
nueva firma fallible y propagar el error hasta el resultado de análisis, sin reemplazarlo por `outside`, cero o un
resultado convergido. La ruta de modelos sin grilla se compara por identidad contra el candidato previo.
