# Director

Estudio de dirección 3D para películas hechas con IA. Montas una maqueta, diriges cámaras y acción, y exportas el paquete que HappyWan necesita: video guía, referencias, fotogramas clave y prompt.

## Instalar

La app de escritorio funciona en Windows y necesita [Node.js](https://nodejs.org). Abre `Director.cmd`: la primera vez descarga lo que falta y puede tardar unos minutos.

La versión de navegador no necesita instalación.

## Abrir

- **Escritorio:** doble clic en `Director.cmd`.
- **Navegador:** doble clic en `Director.html` con Chrome o Edge.

Cada uno guarda su propia copia automática. Para pasar un proyecto de uno a otro usa *Proyecto > Descargar proyecto (.director)*.

## Empezar rápido

En *Escenario*, sin IA y sin gastar cuota:

- **Empezar con una escena:** diálogo, calle, campamento, sala, base polar, espacio, carretera o persecución, con su cámara lista. Aparece cuando el proyecto está vacío.
- **Agregar al instante:** casi 90 elementos, como personas, vehículos, casas, árboles y muebles. Búscalos por nombre y agrega 1, 5 o 15 por clic.
- **Equipo de personaje:** traje espacial, casco, mochila o sombrero que siguen al cuerpo cuando lo articulas.

## Flujo

1. **Referencias.** Agrega las imágenes que definen personajes, lugar y objetos. En cada una elige **Low poly blanco** o **3D texturizado** y pulsa *Crear en 3D*.
2. **Escenario.** Mueve lo creado, pide más con *Crear con palabras*, arma volúmenes a mano o importa GLB, OBJ o STL. `K` fija claves, `A` articula personajes y `E` edita piezas.
3. **Dirección.** Elige encuadre, óptica y movimiento, o entra al visor con `V` y graba la cámara caminando.
4. **Secuencia.** Ordena planos, compara tomas y revisa la continuidad.
5. **Exportar.** Revisa los avisos, ajusta el prompt y pulsa *Generar video*, o descarga el ZIP para subirlo tú.
6. **Resultado.** Abre el video generado, compáralo con la guía, marca desvíos y prepara la corrección de un solo plano.

### Generar video con tu cuenta

Funciona en la app de escritorio. Cada persona conecta la suya en *Exportar > Conectar cuenta*:

| Servicio | Modelo | Qué necesitas | Costo que muestra |
|---|---|---|---|
| Higgsfield | HappyWan | Iniciar sesión en el navegador | Exacto, en créditos |
| Alibaba Model Studio | HappyWan | Clave de API y Workspace ID (Singapur o Pekín) | Estimado en dólares, solo Singapur |
| Meta Model API | Muse Video 2 | Clave de API | Estimado en dólares |

- Nada se genera hasta que ves el costo y confirmas. Higgsfield necesita recibir los archivos para cotizar; Alibaba y Meta los reciben al confirmar.
- Las claves de Alibaba y Meta se cifran con Windows. La sesión de Higgsfield la guarda su herramienta oficial, en la carpeta de datos de Director. Ninguna viaja en los proyectos.
- Puedes cerrar la app mientras se genera: al volver, recupera el video. Alibaba solo conserva la tarea 24 horas.
- Meta trabaja en 720P, de 4 a 30 s. Director divide la secuencia en bloques de unos 10 s, siempre en un corte, como recomienda su guía.
- Los precios estimados están en `electron/video.cjs` (`PRECIO`), consultados el 25 de diciembre de 2026.

### Cómo se crea el 3D

| Acabado | Lugares, objetos y vehículos | Personajes |
|---|---|---|
| **Low poly blanco** | Un LLM mira la foto y la reconstruye con piezas simples. Un lugar llega separado en elementos: casa, auto, árbol. | Cuerpo articulado en blanco |
| **3D texturizado** | Relieve de la foto con sus colores, calculado en tu equipo | El mismo cuerpo, vestido con la foto |

**Quién construye.** En escritorio, Director usa Claude Code, Codex o Hermes si están instalados, con tu cuenta y tu cuota. También puedes copiar el encargo a cualquier chat y pegar la respuesta. Sin LLM queda el *relieve rápido*. La imagen solo sale de tu equipo si eliges un asistente o la subes tú a un chat; las fotos marcadas como Personaje se procesan siempre en local.

**Desde un fotograma de otra IA.** *Referencias > Pedir fotograma a una IA* te da un prompt para que la imagen salga fácil de separar. Trae el resultado, marca que define el lugar y pulsa *Crear en 3D*: cada elemento queda por separado, incluso lo que flota. Director deduce la altura, inclinación y lente de la cámara a partir de todos los objetos, así que sirven vistas a nivel, elevadas o de diorama, y los interiores llegan con sus muros (el techo queda oculto en la lista).

**Revisión por objeto.** Al terminar, el asistente compara tu imagen con la maqueta y cambia solo lo que falta, mira hacia otro lado o no se reconoce. Es un segundo pedido y gasta cuota: se apaga con *Revisar al terminar de crear*. Lo que moviste a mano no se toca, y deshacer quita la revisión sin perder la escena. Con Hermes, que recibe una sola imagen, corrige giros y formas, pero no posiciones ni faltantes.

**Malla para un protagonista.** Selecciona un elemento que venga de una imagen y pulsa *Crear malla desde la imagen*. Usa SAM 3D con tu cuenta de Higgsfield, solo en escritorio, y muestra el precio antes de cobrar. La versión anterior queda guardada para volver a ella. La malla no se articula.

**Piezas.** Cada volumen se compone de cajas, cilindros, conos, arcos, rocas, macizos y otras formas. Puedes mover, escalar, duplicar, reflejar o borrar cada una, pedir un cambio con palabras, o separar una pieza para animarla, como una puerta o una rueda.

**Llevarlo a otro programa.** *Proyecto > Exportar escena 3D (GLB)* abre en Blender, en un motor o en un programa propio en C++.

### Personajes low poly

Al ponerlos en la escena, Director busca las articulaciones en la foto y te las muestra para corregirlas. Admite una o dos cabezas y dos o cuatro brazos. Mientras articulas:

- Arrastra los puntos naranjas para llevar manos, pies y cadera. Codos y rodillas se doblan solos, y los pies quedan plantados al bajar la cadera.
- Haz clic en cualquier parte del cuerpo para girar esa articulación, o usa los deslizadores.
- `K` fija la pose. Avanza el tiempo, cambia el cuerpo y el movimiento intermedio se calcula solo.
- *Reflejar*, *Copiar pose* y *Pegar pose* funcionan entre fotogramas y personajes.

En *Exportar*, **La película final se ve** decide si el prompt pide una película realista o low poly.

El botón *Atajos* muestra todas las teclas. El método creativo está en [DIRECTRICES.md](DIRECTRICES.md).

## Límites

- Modelos: GLB o glTF con todo incluido y sin compresión Draco, OBJ o STL. No lee FBX, USD ni splats.
- El LLM aproxima formas y posiciones. Sirve para dirigir cámaras, no como modelo final, y dos intentos no salen iguales.
- Desde el navegador no se puede generar video: usa la app de escritorio o el ZIP.
- Una foto solo contiene su cara visible. En low poly, la espalda se completa con los colores del frente. En realista la figura no tiene espalda ni se articula.
- Los dedos se cierran juntos y la cara no gesticula.
- Las funciones de foto a 3D descargan su modelo la primera vez y después corren en tu equipo.
- Un recorte 2.5D solo aguanta giros moderados. La revisión avisa cuando la cámara pasa de 40°.

## Desarrollo

| Orden | Qué hace |
|---|---|
| `npm run build` | Genera `Director.html` |
| `npm test` | Pruebas del núcleo |
| `npm run e2e` | Recorrido completo en Chrome, requiere ffmpeg |
| `node tests/photos.mjs lugar.png personaje.png objeto.png carpeta` | Prueba la conversión de fotos con los modelos reales |
| `node tests/build.mjs respuesta.txt foto.png` | Prueba la creación y la edición de piezas |
| `node tests/ia.mjs foto.png entorno "Claude Code"` | Construye con el asistente real. Gasta cuota |
| `node tests/video-app.mjs foto.png` | Recorre conexión, costo y generación con la red simulada. No gasta |
| `node tests/inicio.mjs foto.png` | Prueba el comienzo rápido, la revisión y la malla. No gasta |
| `node tests/rig.mjs` | Prueba la articulación con el ratón |
| `npm start` | Compila y abre la ventana de escritorio |

`src/model.js` define los datos y el muestreo por fotograma. `camera.js`, `analyze.js` y `prompt.js` son lógica pura. `build.js` define el formato de piezas que escriben los LLM y la perspectiva; `electron/ia.cjs` los ejecuta sin herramientas. `electron/video.cjs` contiene los conectores de video y `src/video.js` sus pantallas. `kit.js` es el catálogo de elementos y escenas listas. `rig.js` es el esqueleto, `body.js` la malla low poly y `skin.js` la viste con la foto. `stage.js` renderiza y `export.js` codifica fotograma a fotograma.

## Licencia

[MIT](LICENSE).
