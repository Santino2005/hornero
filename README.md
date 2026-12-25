# Hornero

Una web para aprender guitarra criolla por tu cuenta, desde cero hasta un nivel intermedio, en un año de prácticas diarias.

**Página:** https://guitarra-six.vercel.app

El camino es el diapasón de una guitarra: cada semana es el espacio entre dos trastes y cada una de sus seis prácticas está sobre una cuerda. La sexta práctica es el desafío de la semana.

![Camino de aprendizaje sobre el diapasón](docs/img/diapason.png)

## Funcionalidades

### Disponibles

- [x] Plan de un año: 12 unidades, 52 semanas y 312 prácticas
- [x] Sesión diaria de 15, 30 o 60 minutos, a elección cada día
- [x] Lo que no se llega a practicar queda primero para el día siguiente
- [x] Tutoriales de YouTube en las 52 semanas
- [x] Desafío semanal con autoevaluación
- [x] Diagramas de acordes con la digitación
- [x] Metrónomo con pulso inicial y objetivo por ejercicio
- [x] Reloj por tarea
- [x] Racha con un día de descanso semanal, y puntos
- [x] Repaso de cualquier práctica terminada, y vuelta atrás entre tareas
- [x] Fecha estimada de fin según el tiempo diario
- [x] Diseño para computadora y celular

### Escucha y cámara (en prueba)

- [x] Afinador por cuerda
- [x] Reconocimiento del acorde que suena, por micrófono
- [x] Conteo de cambios de acorde por minuto
- [x] Medición del pulso en ejercicios de negras y corcheas
- [x] Posición estimada de los dedos sobre el diapasón, por cámara
- [x] Siete desafíos medidos con el micrófono; el resto se autoevalúa
- [ ] Calibración con más guitarras, cámaras y ambientes

### Comparación con otra interpretación (en prueba)

- [x] Referencia por link de YouTube, compartiendo la pestaña (navegadores de escritorio compatibles)
- [x] Referencia por archivo de audio o video propio, sin subirlo
- [x] Puntaje de acordes, tiempos y dedos, con los momentos a corregir
- [ ] Ajuste de la tolerancia con más personas tocando la misma canción

### Recordatorios y cuenta

- [x] Evento diario en Google Calendar, o archivo .ics para otros calendarios
- [x] Notificaciones y email diarios (requieren cuenta y configurar el servidor)
- [x] Cuenta con Google y progreso compartido entre dispositivos (requiere configurar el servidor)

![Una práctica con reloj, acordes y metrónomo](docs/img/practica.png)

## El plan

| Unidad | Tema | Al terminar |
| --- | --- | --- |
| 1 | Primeros sonidos | Afinás, pulsás con p-i-m-a y tocás tu primera melodía |
| 2 | Acordes abiertos | Armás siete acordes y cambiás entre ellos a tiempo |
| 3 | Rasgueo | Acompañás una canción completa |
| 4 | Arpegios | Tocás La casa del sol naciente |
| 5 | Leer y tocar melodías | Leés partitura en primera posición |
| 6 | Cejilla | Fa y Si menor dejan de frenarte |
| 7 | Ritmos de acá | Acompañás zamba, chacarera y milonga |
| 8 | Técnica | Ligás, subís por el mástil y tocás Malagueña |
| 9 | Entender la armonía | Cambiás canciones de tono |
| 10 | Repertorio clásico | Tocás Romance anónimo completo |
| 11 | Improvisar y escuchar | Improvisás en La menor y sacás canciones de oído |
| 12 | Tu recital | Tocás cinco temas seguidos frente a alguien |

El año está calculado con 30 minutos por día, seis días por semana. Con 15 minutos lleva cerca de dos.

## Privacidad

El progreso se guarda en el navegador. Si entrás con tu cuenta, también se guarda en la base de datos, junto con tu nombre, tu email y tus recordatorios; la cuenta se puede borrar desde Ajustes. El audio y el video se analizan en el dispositivo: no se suben ni se guardan. El modelo que detecta la mano se descarga de los servidores de Google al abrir la cámara.

## Desarrollo

Requiere Node 22.18 o superior. Está hecho con Next.js, React y TypeScript.

```bash
npm install
npm run dev
```

La página queda en `http://localhost:3000`. Sin variables de entorno funciona completa en el navegador, salvo la cuenta, las notificaciones y el email.

| Variable | Para qué |
| --- | --- |
| `DATABASE_URL` | Postgres; las tablas se crean con `node --env-file=.env.local scripts/migrate.mjs` |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Sesiones |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Entrar con Google; redirección `<origen>/api/auth/callback/google` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Notificaciones |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email |
| `EMAIL_ONLY_TO` | Opcional: limita el email a una dirección, para usar Resend sin dominio propio |
| `APP_URL` | Dirección pública, para los links de los recordatorios |

| Comando | Qué hace |
| --- | --- |
| `npm test` | Tests de la lógica y del plan de estudio |
| `npm run typecheck` | Control de tipos |
| `npm run build && npm run test:e2e` | Recorridos en navegador, en tamaño computadora y celular |
| `npm run check:videos` | Confirma que los videos sigan disponibles en YouTube |

| Ubicación | Contenido |
| --- | --- |
| `src/lib/curriculum/weeks.ts` | Contenido de las 52 semanas |
| `src/lib` | Sesión, racha, progreso y acordes |
| `src/lib/audio` | Afinación, acordes y pulso |
| `src/lib/vision` | Mano y diapasón |
| `src/lib/reference` | Análisis y comparación de interpretaciones |
| `src/lib/server`, `db` | Cuenta, recordatorios y base de datos |
| `src/components` | Interfaz |
| `docs/superpowers` | Diseño y planes de cada etapa |

Los videos pertenecen a sus autores y se reproducen con el reproductor de YouTube.
