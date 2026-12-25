# Etapa 2: escucha y cámara

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Se ejecuta en la misma sesión.

**Goal:** afinar, reconocer acordes, medir el pulso y orientar los dedos, todo dentro del navegador.
**Architecture:** funciones puras sobre muestras de audio y puntos de la mano (`src/lib/audio`, `src/lib/vision`), con hooks finos
que las conectan al micrófono (AudioWorklet) y a la cámara (MediaPipe Hand Landmarker).
**Spec:** `docs/superpowers/specs/2026-12-25-hornero-design.md`

## Global Constraints
- Ni audio ni video salen del dispositivo ni se guardan.
- El sonido manda: si el acorde suena bien, la cámara no lo contradice.
- MediaPipe estima también los dedos tapados y no avisa cuáles son. Las indicaciones de la cámara se redactan como sugerencia.

### Task 1: Audio puro
`pitch.ts` (`detectPitch`, `nearestString`), `chroma.ts` (`chroma`, `matchChord`), `rhythm.ts` (`OnsetDetector`, `rateRhythm`),
`tracker.ts` (`ChordTracker`, `countChanges`). Tests con cuerdas sintetizadas (Karplus-Strong) y medición con grabaciones reales.
### Task 2: Visión pura
`homography.ts` (`solveHomography`, `project`), `fretboard.ts` (`locate`, `checkFingers`).
Diapasón en milímetros: tiro 650, 43 entre cuerdas extremas en la cejuela y 52 en el traste 12.
### Task 3: Afinador en `/afinador`
### Task 4: Panel de escucha y cámara dentro de la práctica
### Task 5: Desafíos con medición automática
Solo los que se pueden medir: cambios por minuto y pulso. Los demás siguen con autoevaluación.
### Task 6: Prueba de punta a punta con micrófono y cámara simulados
