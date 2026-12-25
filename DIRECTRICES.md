# DIRECTOR · Del guion a la guía de movimiento

Método adaptado del [tutorial de Chase AI](https://www.youtube.com/watch?v=ezoixH2YtUQ), el [motor original](https://github.com/cth9191/cpp-motion-guide) y las [notas de producción de WHITEOUT](https://github.com/cth9191/cpp-motion-guide/blob/main/WHITEOUT.md). La implementación de DIRECTOR es independiente.

## 1. Decidir antes de renderizar

Escribe en dos frases qué sabe el espectador al comenzar y qué descubre al final. Fija lugar, hora, clima, escala real, duración y número de planos. Aprueba primero una tabla con: entrada, salida exclusiva, fotogramas, posición de cámara, focal, movimiento, acción y descubrimiento. Trabaja a 24 fps con cortes en fotogramas enteros. Comprueba que no haya huecos ni solapamientos. Si un plano no aporta información, prueba quitarlo.

## 2. Construir una maqueta legible

- Usa geometría simple. Coloca algo familiar junto a un sujeto enorme para dar escala. Comprueba las siluetas en miniatura.
- Distingue personajes y objetos por forma o color. Documenta qué representa cada uno; esos colores no son el vestuario final.
- Coloca la cámara donde podría operar un equipo real. Distingue desplazar la cámara de cambiar la focal. Revisa horizonte, miradas y dirección de pantalla entre cortes.
- Separa cuerpo, cabeza y mirada si la acción lo exige. Anota lo que la maqueta no muestra, por ejemplo nieve, polvo o interpretación facial.
- Reproduce sin sonido. Si el giro narrativo no se entiende, corrige posición, tiempo o encuadre antes de generar. Exporta la guía sin textos ni controles.

## 3. Separar movimiento de apariencia

El video guía comunica cortes, trayectoria, escala y momentos clave. Las imágenes comunican identidad, proporciones, vestuario, entorno y luz. Numéralas en orden de carga. Para cada una escribe qué define, qué no debe copiarse y en qué planos aplica. Si una generación acierta un encuadre, guarda ese fotograma como referencia de continuidad.

## 4. Preparar HappyWan

WHITEOUT terminó con 11 planos en 25 segundos, una guía muda y nueve imágenes. El autor usó Higgsfield, 480p, 16:9 y audio activado para la generación. Son decisiones de ese corto, no requisitos universales. Los 12 planos de la comparación técnica no son el montaje definitivo.

Plantilla para completar según el orden real de adjuntos en Higgsfield:

```text
OBJETIVO: [duración, número de planos, cambio dramático y revelación].
@video1: seguir cortes, encuadre, escala y tiempos de acción. Las figuras indican posiciones, no el acabado final.
@image1: [identidad y planos]. @image2: [entorno y planos].
CONTINUIDAD: [qué permanece fijo, dirección de movimiento y luz].
PLANOS: [entrada–salida, óptica, movimiento, acción, qué ocultar hasta cuándo].
SONIDO: [ambiente, acentos sincronizados, silencios].
```

## 5. Corregir sin rehacer la secuencia

Compara guía y resultado en cada corte. Marca primer fotograma del error y clasifícalo: tiempo, cámara, identidad o continuidad. Regenera solo el tramo defectuoso. Para controlar una revelación, prueba un inicio sin el elemento y un final que lo muestre. Conserva el audio original si funciona. En la [API de HappyWan](https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference), los fotogramas inicial/final no se mezclan con imágenes, audio o video de referencia en la misma solicitud. Verifica las opciones del proveedor. La trayectoria es una guía, no una garantía.

## Aplicación propia · piloto La llegada

| Fotogramas [inicio, fin) | Cámara | Qué debe entenderse |
|---|---|---|
| 0–96 | 24 mm, acercamiento | La figura da escala al paisaje. |
| 96–168 | 50 mm, travelling lateral | Algo le hace apartar la vista. |
| 168–240 | 85 mm, fija | Vemos la luz en su cara antes que la nave. |
| 240–360 | 18 mm, contrapicado y paneo | La nave lo aplasta con su escala. |
| 360–480 | 35 mm, retroceso | No venía sola: hay una flota. |

Criterio de aprobación: los cortes caen en su fotograma, ni la nave ni la flota se anticipan, las siluetas se distinguen en miniatura y la guía sale sin interfaz. Falta la prueba que decide todo: generar en HappyWan la misma guía en color plano, arcilla y color por elemento, y comparar cuál conserva mejor la cámara sin contaminar la imagen.
