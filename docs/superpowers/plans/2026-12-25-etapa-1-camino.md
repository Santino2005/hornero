# Etapa 1: camino, lecciones y progreso

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Se ejecuta en la misma sesión.

**Goal:** una web usable todos los días, con el año completo cargado y el progreso guardado.
**Architecture:** los datos del plan y la lógica (sesión, racha, guardado) son módulos puros en `src/lib`; React solo los muestra.
**Tech Stack:** Next.js 16, React 19, TypeScript, CSS propio, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-25-hornero-design.md`

## Global Constraints
- 12 unidades, 52 semanas, 6 prácticas por semana; 30 min centrales y 30 extra por práctica.
- Sesiones de 15, 30 o 60 min. Textos en español rioplatense.
- Sin commits: solo si se piden explícitamente.

### Task 1: Plan de estudio
**Files:** `src/lib/curriculum/{types,weeks,index}.ts`, `src/lib/chords.ts`, `tests/curriculum.test.ts`, `scripts/check-videos.mjs`
**Produces:** `UNITS`, `WEEKS`, `NODES: PracticeNode[]`, `getNode(id)`, `getTask(id)`, `CHORDS`
- [x] Test: 52 semanas, 312 nodos, 30+30 min, ids únicos, acordes existentes, un video o más por semana
- [x] Datos y generación de tareas
- [x] `npm run check:videos` confirma cada video con oEmbed

### Task 2: Sesión, racha y guardado
**Files:** `src/lib/{session,streak,progress,dates}.ts`, `tests/{session,streak,progress}.test.ts`
**Produces:** `planSession(progress, minutes, today)`, `completeTask(progress, taskId, today)`, `currentNode(progress)`,
`estimateFinish(progress, minutes, today)`, `streak(days, today)`, `parseProgress(raw)`
- [x] Tests de arrastre con 15 min, cruce de práctica, extras con 60, recarga, cambio de tiempo, descanso semanal
- [x] Implementación mínima

### Task 3: Pantalla del camino
**Files:** `src/app/{layout,page,globals.css}`, `src/components/{Path,TodayPanel,Hornero}.tsx`, `src/lib/useProgress.ts`
- [x] Camino con nodos hechos, actual y bloqueados; panel de hoy con elección de tiempo

### Task 4: Pantalla de práctica
**Files:** `src/app/practica/page.tsx`, `src/components/{Practice,Metronome,ChordDiagram,Video,Timer}.tsx`
- [x] Una tarea por vez, con video, acordes, metrónomo y reloj; cierre con resumen

### Task 5: Verificación
**Files:** `tests/e2e/flow.spec.ts`
- [x] Vitest, typecheck, build y Playwright en 1440 px y 390 px; revisar capturas
