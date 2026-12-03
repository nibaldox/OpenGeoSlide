# RMI · Revisión del bloque MB-F (rol del muro, barrido de M-P y pilas)

Revisión sobre `4ba8db71`: la rama `mbf-integracion` con MB-E35 (web y motor), MB-E34.5 y MB-E36 integrados. Hubo dos
lentes, cada una en un clon congelado de solo lectura y con modelos propios:

- **Lente S** (Antigravity, Gemini): el rol en la web y en el formato. Usó Chrome sobre la web construida desde el commit
  y `ogs analyze`.
- **Lente T** (Terra): el cálculo. Usó el binario nuevo y el de `a2bc7a9b`, con cSlope 0.1.0 como oráculo.

Las dos dieron **APTO CON CORRECCIONES**. El arbitraje es el contrato MB-E37 (`briefs/08_CONTRATOS_MB.md`).

## Lo que confirmaron

- **MB-E36** (lente T):
  - FHWA, búsqueda con n = 90: el motor anterior da M-P 0,56567 (λ = −3,206, con `negative_lambda` y
    `negative_effective_normal_major`); el nuevo da 1,58257 (λ = 0,571), sin avisos. El círculo ganador cambia.
  - m8, con anclajes, n = 60 y 90: sin raíz espuria.
  - Cinco funciones f(x), incluida `data_points`, y ocho grietas (0,25 a 2 m, secas y llenas) en un círculo de 400
    dovelas: el motor anterior y el nuevo dan lo mismo, y cSlope converge en todos.
  - 240 círculos y 1200 geometrías con anclajes, al azar: ninguna pierde la convergencia y ningún FS cambia más de 0,001.
  - D09 con `data_points`: cambio relativo 1,1e-11, dentro de la cota 1e-9 de E13l-4.
  - La lente S vio, en la superficie fija de X-36, el paso de la raíz espuria a `no_lambda_root`.
- **El rol no cambia la física** (las dos lentes): el informe con rol es idéntico bit a bit al del mismo modelo sin rol,
  salvo el aviso. Lo comprobaron en la superficie fija, la búsqueda, el contacto a ±1 mm, el espejo, Taylor, Monte
  Carlo, la rueda de Python y 17 modelos propios en la web.
- **El aviso** «n de m bases» coincide con la regla de MB-E35.7.a en la tabla, Diagnósticos, el PDF y el CSV. Se
  probó en SI, imperial, espejo, grieta, rebanadas inertes, búsqueda y con dos materiales con rol.
- **Formato:** 29 archivos mal formados. La web y el motor dan el mismo texto en cada rechazo de versión y de valor, y
  nada se abre a medias. El orden de las puertas de versión es el del contrato.
- **Editor:**
  - El rol sobrevive a «Dividir región», a la importación de DXF («Agregar» y «Reemplazar»), a deshacer y rehacer, al
    guardar y reabrir, al borrador recuperado y a la conversión de unidades de ida y vuelta (FS igual a 1e-13).
  - Ninguna acción crea ni quita el rol.
- **Las pilas:** ningún texto dice «conservador» ni «lado seguro».

## Hallazgos y arbitraje

| ID | Severidad (revisor → arbitraje) | Hallazgo | Decisión |
|---|---|---|---|
| R-S-01 | ALTA → MEDIA | La revisión del muro contaba las dovelas aéreas sobre el muro como cruce y bloqueaba un FS que el motor no marca | Adoptado (MB-E37.1): solo cuentan las bases de suelo |
| R-S-02 | ALTA → MEDIA | Con un suelo propio de 5000/45, quitar el muro sin uso se rechazaba con un texto que no explicaba la causa | Adoptado (MB-E37.2): el texto nombra el suelo y la causa |
| R-S-03 | MEDIA | «Ir al campo» del aviso iba al primer material de la lista | Adoptado (MB-E37.3) |
| R-S-04 | MEDIA → BAJA | La garantía no decía qué pasa si un archivo editado a mano agrega el rol a otro material | Adoptado, solo el texto (MB-E37.4) |
| R-S-05, R-T-01 | MEDIA | La nota de las pilas decía «0,1 % a 6 %» sin aclarar la malla; con la del puente, FHWA llega a 9,8 % | Adoptado (MB-E37.8) |
| R-T-02 | BAJA | «Varía 2 a 4 % según la malla» generalizaba a los cuatro muros | Adoptado (MB-E37.8) |
| R-S-06 | BAJA | El bloqueo de talud a muro nombraba la constante y no el material | Adoptado (MB-E37.5) |
| R-S-07 | BAJA | Comentario inexacto en `protection.ts` | Adoptado (MB-E37.6) |
| R-S-08 | BAJA | El Informe marca todos los métodos y la tabla uno por uno | Sin cambio: es el contrato (MB-E31.2 y MB-E32.1) |
| R-S-09 | BAJA | `role` fuera de un material da el texto genérico de campo desconocido | Sin cambio |

## Lo que no se revisó

- La batería de búsqueda fina con n de 60 a 120 en todos los muros y las cargas.
- Accesibilidad automatizada y anchos móviles.
- Las 51 diferencias de identidad del corpus las volvió a medir el coordinador: todas en M-P y sin cambio de superficie crítica (MB-E37.10).
