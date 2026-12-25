# Hornero: aprender guitarra criolla en un año

Aprobado en chat el 2026-12-25.

## Objetivo
Web en español para que una persona sola pase de cero a nivel intermedio en guitarra criolla en 52 semanas,
con práctica diaria, evaluación por cámara y micrófono, comparación contra un video de referencia y recordatorios.

**Intermedio** significa, al terminar: cambiar acordes abiertos y con cejilla sin cortar el pulso, tocar zamba,
chacarera y milonga, arpegiar con p-i-m-a, tocar una obra completa (Romance anónimo) e improvisar con la pentatónica.

## Decisiones
- Una sola persona usuaria, diestra. Interfaz en español rioplatense.
- Online en Vercel. Cámara y micrófono se analizan en el navegador; el video no se sube.
- Next.js + TypeScript. En la etapa 1 el progreso vive en `localStorage`; en la 4 se sincroniza con Postgres y login de Google.
- Paleta marrón y crema. Mascota: un hornero.

## Plan de estudio
- 12 unidades, 52 semanas, 6 prácticas por semana (312 nodos). La sexta es el desafío semanal.
- Cada práctica tiene 30 min de tareas centrales y 30 min de tareas extra.
- Cada semana enlaza al menos un tutorial de YouTube existente e insertable.

## Sesión del día (15, 30 o 60 min)
- 15: las primeras tareas centrales pendientes hasta sumar 15. Lo que falta queda primero para el día siguiente.
- 30: tareas centrales pendientes hasta sumar 30; puede cruzar a la práctica siguiente.
- 60: lo mismo que 30, más las tareas extra de la práctica actual.
- Una práctica se completa cuando todas sus tareas centrales están hechas. Las extra nunca bloquean.
- La sesión armada se conserva durante el día aunque se recargue la página.
- Se muestra la fecha estimada de fin según el tiempo elegido: con 15 min diarios el plan lleva cerca de dos años.

## Racha
Cuenta días locales con al menos una tarea hecha. Hoy sin practicar todavía no la corta.
Se permite un día de descanso cada siete sin perderla; el descanso no suma.

## Etapas
1. Camino, lecciones, progreso, metrónomo y diagramas de acordes. El desafío se autoevalúa.
2. Afinador, reconocimiento de acordes y ritmo por micrófono; mano sobre el diapasón por cámara (MediaPipe + homografía
   desde cuatro esquinas marcadas a mano, idea tomada de TP3 y TP Final de Visión Artificial).
3. Referencia: link de YouTube insertado y analizado compartiendo la pestaña, o archivo subido (única opción en celular).
   Compara acordes y tiempos; compara dedos solo si se ven mano y diapasón.
4. Recordatorios (notificación push, email, link de evento recurrente en Google Calendar), sincronización y publicación.

## Límites conocidos
- MediaPipe estima los dedos tapados sin avisar cuáles son. Por eso las indicaciones son sugerencias, exigen repetirse en
  varios cuadros y se ocultan si el acorde suena bien.
- Acordes que difieren en una séptima (Sol y Sol 7) no se distinguen de forma confiable por sonido.
- La precisión real de cámara y micrófono se calibra con la persona tocando; las pruebas sintéticas no la garantizan.

## Errores (etapa 1)
- Progreso guardado ilegible: se conserva una copia en otra clave y se empieza de cero.
- Sin `localStorage`: la app funciona durante la visita y avisa que no puede guardar.
- Video no disponible: siempre hay link para abrirlo en YouTube.
