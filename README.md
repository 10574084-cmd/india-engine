# India Engine

Motor de **Friday Night Funkin'** para el navegador (TypeScript + Canvas + WebAudio + Lua vía wasmoon) con
soporte de mods estilo Psych 0.7.x: charts JSON, personajes Sparrow, stages JSON/Lua, eventos, tipos de nota,
scripts Lua con la API de Psych, mods en `.zip` o carpeta.

## Cómo usarlo

```bash
npm install
npm run extract -- ruta/a/FNF-PsychEngine-0.7.3.zip   # extrae assets/ a public/ (solo desarrollo local)
npm run dev                                           # http://localhost:5173
```

También puedes **no** extraer nada y, ya en la página, usar los botones de la barra superior (pasa el ratón
arriba): *Cargar assets base (.zip)*, *Agregar mod (.zip)* o *Agregar mod (carpeta)*. Arrastrar un `.zip` sobre
la ventana también funciona. Los assets del juego base **no están en este repositorio**.

`npm run build` genera la versión estática en `dist/`.

## Controles
`A S W D` o flechas para las notas · `Enter` aceptar · `Esc` pausa/volver · `R` reiniciar (mata la run).

## Qué está implementado
- Reloj de canción sobre `AudioContext` (sincronía precisa), cambios de BPM, cuenta atrás, pausa, game over, reintento.
- Notas con sustains, ventanas Sick/Good/Bad/Shit, puntuación, combo, salud, rating, splashes, ghost tapping, botplay, downscroll, middlescroll.
- Notas coloreadas por paleta RGB (equivalente al shader de Psych), `disableNoteRGB`, `arrowSkin`, `splashSkin`.
- Personajes (`characters/*.json`, atlas Sparrow, offsets, `danceLeft/danceRight`, miss, `-alt`, `Change Character`).
- Stages: JSON + `stages/<nombre>.lua`. Escenario `stage` (semana 1) nativo.
- Eventos: Hey!, Set GF Speed, Add Camera Zoom, Camera Follow Pos, Alt Idle Animation, Screen Shake, Play Animation,
  Change Scroll Speed, Change Character, Set Property, Play Sound y cualquier `custom_events/*.lua`.
- Tipos de nota: Hurt Note, Alt Animation, No Animation, GF Sing, Hey! y `custom_notetypes/*.lua`.
- Lua (wasmoon): ~200 funciones de la API (sprites, texto, tweens, timers, cámaras, propiedades, sonido, save data...)
  y los callbacks `onCreate`, `onCreatePost`, `onUpdate`, `onBeatHit`, `onStepHit`, `onSectionHit`, `onEvent`,
  `goodNoteHit`, `noteMiss`, `opponentNoteHit`, `onSpawnNote`, `onSongStart`, `onEndSong`, `onGameOver`, `onTweenCompleted`, `onTimerCompleted`...
- Mods: `.zip`/carpeta con detección automática de raíz, `pack.json` (`runsGlobally`), búsqueda sin distinguir mayúsculas.

## Limitaciones conocidas (hoja de ruta)
- **HScript** (`.hx`) y `runHaxeCode`: no soportado.
- **Shaders** (`initLuaShader`, `setSpriteShader`...): se ignoran con aviso.
- **Videos/cutscenes/diálogos**: se omiten (la canción arranca directo).
- **Atlas Animate** (`loadAnimateAtlas`), reflexión Haxe (`createInstance`, `callMethod`), substates custom: no soportado.
- Escenarios vanilla que eran código Haxe (spooky, philly, limo, mall, school, tank) usan un fondo neutro; los mods traen los suyos en Lua.
- Notas pixel (week 6) y modo historia/menús completos: pendientes.
- Un mod muy scripteado puede fallar en funciones concretas: los errores de Lua salen en pantalla y en la consola.

Mira `NOTICE.md` para los créditos y licencias.

## Lua: extras de India Engine
Además de la API de Psych 0.7.3, India Engine soporta:
- **Video**: `startVideo(archivo, puedeSaltar)` y `makeVideoSprite(tag, archivo, x, y, cam, loop)` (mp4/webm en `videos/`), con el callback `onVideoCompleted(tag)`.
- **Diálogo**: `startDialogue(archivo, musica)` con cuadro, retratos y los callbacks `onNextDialogue` / `onSkipDialogue`.
- **Substates de Lua (GUI)**: `openCustomSubstate`, `closeCustomSubstate`, `insertToCustomSubstate` y los callbacks `onCustomSubstateCreate/Update/Destroy`.
- **Ratón**: `mouseClicked`, `mousePressed`, `mouseReleased`, `getMouseX/Y`, `setMouseVisible` y `FlxG.mouse.*`.
- **Reflexión**: `callMethod`, `callMethodFromClass`, `createInstance`, `addInstance`, `instanceArg`.
- Logros (`unlockAchievement`…), `saveFile` / `deleteFile`, `FlxColor`.

## Stages y HScript
Formas de cargar un stage (se buscan en el mod actual, mods globales y assets):
1. `stages/<nombre>.json` de Psych, incluida la lista `objects` de Psych 1.0 (sprites, animados, cuadrados y marcadores `gf`/`dad`/`boyfriend` para ordenar capas).
2. `stages/<nombre>.lua` (Lua).
3. `stages/<nombre>.hx` (HScript).
4. Los stages vanilla (spooky, philly, limo, mall, school, tank…) están portados en TypeScript.

HScript (`.hx` en `scripts/`, `stages/`, `custom_events/`, `custom_notetypes/`, y `runHaxeCode` desde Lua) corre con un intérprete propio de Haxe: variables, funciones, clases de Flixel más usadas (`FlxSprite`, `FlxText`, `FlxTween`, `FlxTimer`, `FlxG`, `FlxColor`, `BGSprite`, grupos…), `Paths`, `Std`, `Math`, `Reflect`, `Json`, `ClientPrefs`, etc. Todas las funciones de la API de Lua también están disponibles. Aún no soporta `class`/`typedef`/`enum` dentro de scripts ni shaders.

## Pack de scripts Lua incluidos
En **Options** hay una sección de scripts que se activan/desactivan: Game Over+, Pulso de fondo, Lluvia, Nieve, Viñeta, Cámara con vaivén, Iconos con rebote, Drenar vida, Mostrar ms y Flash al fallar. Están en `src/builtin/scripts.ts` y sirven de ejemplo.
Nuevo para mods: `GameOverSubstate.characterName/deathSoundName/loopSoundName/endSoundName` (con `setPropertyFromClass`), callbacks `onGameOverConfirm`, `onEventPushed`, `goodNoteHitPre`, `opponentNoteHitPre`, `onKeyPressPre`, `onKeyReleasePre`, `onRecalculateRating`, y funciones `setScoreText`, `callOnScripts`. Los sprites en la cámara `other` se dibujan también en la pantalla de Game Over.

## Pico Mix incluido en el juego base
El deploy descarga `pico_mix_psych_port.zip` de la release `ClaudeAi` y lo instala en `public/mods/Pico Mix` (`npm run extract -- base.zip --mod pico.zip`), así que sus 15 canciones salen en Freeplay sin cargar nada.
Para que corra tal cual en Psych 1.0 se añadió:
- **Shaders**: `adjustColor` emulado por píxel en Canvas2D (los demás shaders guardan parámetros y avisan una vez).
- **Atlas de Adobe Animate** (`Animation.json` + `spritemap`): `makeFlxAnimateSprite`, `loadAnimateAtlas`, `addAnimationBySymbol(+Indices)`, `anim.curFrame/length/framerate/pause`. Lo usa el altavoz Abot.
- **Personajes con varias hojas** (`"image": "a, b, c"`), scripts de personaje (`characters/<nombre>.lua`), `addLuaScript` precargado.
- **Orden de carga como Psych**: el script del stage corre antes de crear personajes; el resto (globales, canción, personaje, eventos) después.
- **events.json** sin envoltorio `song`, `seenCutscene`/`songPath`, `getChart`, `coolTextFile`, `Paths.formatToSongPath`, `ClientPrefs.data.language/pauseMusic`.
- **Lua**: `createInstance` de `Character`, `FlxTypeText` (texto que se escribe) y `FlxPieDial`; tablas devueltas por `runHaxeCode`/`runHaxeFunction`/`callMethodFromClass`; `runHaxeCode(code, {vars})`.
- **HScript**: funciones sin llaves, `getLuaObject`, `game.variables`, `SpectralAnalyzer` (audio real vía AnalyserNode), `FlxG.sound.load`, `FlxG.android/touches/onMobile`.
- **Game Over**: `onGameOverStart` corre cuando ya existe el personaje de muerte, `onUpdate` durante la muerte, y sprites de la cámara de juego añadidos al morir se dibujan. Si faltan las imágenes de muerte del mod se usa `bf-dead`.
Limitaciones: shaders `dropShadow`/`textureSwap`/`rain` no se renderizan, y el personaje `pico-holding-nene-dead` (Animate como personaje) aún no.

## Más compatibilidad HScript / Lua

**HScript**: `class` (extends, static, propiedades get/set, `super`), `enum` (simples, con parámetros y `enum abstract`; los constructores también se pueden usar sin prefijo), `typedef`/`interface`/`abstract` (ignorados), `switch` con patrones (`case Run(s) if (s > 5)`, `a | b`, arrays, objetos), `switch` como expresión, literales regex `~/…/flags` (`EReg`), funciones sin llaves, `Std.isOfType`, `Type.*`, `Lambda.*` y más `StringTools`.

**Lua**: `setCameraScroll`, `addCameraScroll`, `getCameraScrollX/Y`, `setCameraFollowPoint`, `addCameraFollowPoint`, `getCameraFollowX/Y`, `setSongPosition`, `luaDebugMode`, `getFileTranslation`, `callOnScripts`, `callOnHScript`, `setOnHScript`, `getOnHScript`, `setOnScripts`, `getOnScripts`.

## Personajes Animate y voces de Pico Mix

- Los personajes cuyo `image` es un atlas de Adobe Animate (`Animation.json` + `spritemap`, incluido el formato comprimido AN/SD/TL) ahora funcionan como `Character` (animaciones por símbolo + índices). Esto arregla las cinemáticas iniciales de Pico, Philly Nice y Blammed (dopplegangers).
- Pico Mix: el archivo `Voices-Player` contiene la voz de BF (aquí el oponente), así que se intercambian las pistas cuando el chart es `psych_v1_convert` y el jugador es un `pico*`.
- `getProperty/playAnim` encuentran objetos creados con `createInstance`; los personajes añadidos con `addInstance` se actualizan.

## Skin "Sserafim BF"

En **Options** hay un botón **Sserafim BF**. Al activarlo, Boyfriend (`bf`, `bf-christmas`, `bf-car`, `bf-dark`) usa la skin de `public/skins/sserafim/` (los mods que traigan su propio BF siguen teniendo prioridad).

## Menú "Mods" (portados) con búsqueda

Nueva pantalla **Mods** en el menú principal: catálogo de mods ya portados (`src/builtin/portedMods.ts`; para añadir uno, agrega una entrada ahí). Tiene una barra con lupa: pulsa `/` (o haz clic en la barra) y escribe para filtrar por nombre, descripción o etiquetas. ENTER abre las canciones del mod en Freeplay (o activa/desactiva una skin).

## Más compatibilidad (HScript/Lua de stages, tweens, cámaras)

- HScript: `game.camGame/camHUD/camOther`, identificadores sueltos de PlayState (`curStage`, `SONG`, `isStoryMode`…), `game.playerStrums.members[i]`, `FlxPoint` completo, `FlxTween` (constantes `LOOPING/PINGPONG/ONESHOT`, `angle`, `color`, `completeTweensOf`, `onComplete(tween)`), `FlxFlicker`, `FlxSpriteUtil`, más funciones de `Paths`.
- Shaders/filtros: `FlxRuntimeShader`, `ShaderFilter`, `createRuntimeShader`, `camera.setFilters([...])` y demás filtros de OpenFL se aceptan sin romper el script (solo `adjustColor` se dibuja).
- `Camera`: `setFilters`, `fill`, `stopFX/stopFlash/stopFade/stopShake`, `scrollX/Y`, etc.
- `triggerEvent('Change Character', …)` con un personaje no precargado lo carga bajo demanda.
- Ventanas (mover/redimensionar la ventana del juego): no se soporta, a propósito.

## Formatos de stage soportados

Un stage se busca por nombre (con variantes de mayúsculas, espacios/guiones) en `stages/`, `data/stages/`, `stages/<n>/stage.*` y `data/stages/<n>/`:

- **Psych** `.json` (0.7 / 1.0 con `objects`, y variantes antiguas con `bf`/`dad`/`gf`, `cameraZoom`, etc.), **Lua** (`.lua`) y **HScript** (`.hx`).
- **V-Slice / FNF 0.5+** `.json` (`props`, `characters`, `cameraZoom`, `zIndex`, animaciones sparrow, rectángulos `#RRGGBB`).
- **Codename Engine** `.xml` (`<sprite>`, `<solid>`, `<boyfriend>`, `<dad>`, `<girlfriend>`, `<anim>`).
- Nombres de stage de otros motores (`halloween`, `christmas`, `warzone`…) se asignan al stage vanilla equivalente si el mod no trae el suyo.

En V-Slice y Codename las posiciones de los personajes son de los pies; el motor las convierte al tamaño del personaje (aproximado).

## Clases HScript extra (auditoría contra Psych 1.0)

Se comparó la API real de Psych (`psychlua/*.hx`, 223 funciones Lua y 47 callbacks): el motor ya cubría casi todo; faltaban `addToGroup`, `removeFromGroup` (ahora reales) y `updateScoreText`. En HScript se añadieron: `File`/`FileSystem` (lectura del VFS, escritura en localStorage), `FlxSave`, `Controls`, `FlxKey`, `FlxSort`, `FlxStringUtil`, `FlxVelocity`, `FlxArrayUtil`, `FlxDestroyUtil`, `FlxCollision`, `FlxGradient`, `FlxRect`/`Rectangle`, `haxe.Timer`, `FlxTimer` estático (`wait`), `Highscore`, `Difficulty`, `Rating`, `Mods`, `Achievements`, `Countdown`, `CustomSubstate`, `MusicBeatState`, `Main`, `Alphabet`, `Character`, `FlxTypeText`, `PsychCamera`, y emulaciones limitadas de `FlxBackdrop`/`FlxTrail`/`FlxBar`/`FlxVideoSprite`. Las ventanas (`Application`/`Window`) siguen sin soportarse a propósito.

## Stages vacíos, cambio de stage y chart editor
- Stages `void`/`empty`/`blank`/`none`/`nostage` (o un JSON con `"objects": []`) se cargan sin fondo ni suelo.
- Scripts: Lua `changeStage('nombre')` (alias `loadStage`, `setStage`, `changeStageJson`, `clearStage()` = void, `getCurrentStage()`); HScript `game.changeStage('nombre')`. Quita el stage anterior, carga el nuevo (JSON/XML/Lua/HScript/void), recoloca a los personajes y llama `onStageChanged(nombre)`.
- Options → **Chart Editor**: al activarlo, pulsa `7` en Freeplay o durante la canción. Clic izq. pone/quita notas, clic der. alarga sustains, `M` mustHit, `Ctrl+S` descarga el JSON, `Enter` prueba la canción, `Esc` sale.

## Mod "Song342" (Mod 36) y activar/desactivar mods
- Portado como paquete instalable: `public/packs/Song342.zip` (16 MB, viene en el repo). En Mods aparece el botón **INSTALAR**; se descarga, se monta y se guarda en el navegador (IndexedDB) para la próxima vez. SUPR (dos veces) lo desinstala. Origen: release `Claudea1`; optimizado de 88 a 16 MB.
- El evento **Change Stage JSON** de ese mod está implementado de forma nativa (`PlayState.changeStage`), así que no se carga su `.hx`.
- Los scripts que llaman a `Application.current.window.alert(...)` o `os.exit()` ya no rompen: la alerta sale como aviso en pantalla y `os.exit` se ignora.
- En **Mods**: ESPACIO (o clic en el interruptor) activa/desactiva un mod. Un mod desactivado no aparece en Freeplay ni ejecuta sus scripts/assets globales; se recuerda entre sesiones (`prefs.disabledMods`).

## Fix Mirrored Charts
Algunos charts (p. ej. Song342) ponen todas las notas en tu lado: en los compases donde la cámara enfoca al oponente (`mustHitSection: false`) las notas están en las columnas 4-7, que Psych lee como del jugador. Si el chart tiene <20 % de notas de oponente y esas secciones traen casi todo en 4-7, India Engine intercambia las mitades de esas secciones (el oponente las toca solo). Se avisa con un toast y se apaga en Options → Fix Mirrored Charts. No modifica el archivo del chart.

## Swap Sides
Options → **Swap Sides** intercambia los lados: tus teclas tocan las notas que normalmente son del oponente (y la cámara sigue el cambio). Útil si un chart te llega "al revés".

## Rendimiento
- **Auto Resolution** (Options, activado por defecto): si el promedio de fotogramas supera ~26 ms, baja la resolución interna del canvas en pasos (×0.8 hasta 0.5) para mantener los FPS; no sube sola. Apágalo para la máxima nitidez.
- **Oclusión de fondos**: si un sprite opaco de pantalla completa tapa todo lo que ve la cámara, no se dibuja lo que hay debajo en esa capa.
- Song342: ~30 fps → ~60 fps en la prueba (7 capas de 1920×1080 apiladas son lo más pesado).

### Opciones de rendimiento (Options)
Modo Rendimiento (activa todas) · Resolución baja 50 % · Auto Resolution · Sin splashes · Sin popups de rating/combo · Ocultar notas del oponente · Ocultar a GF · Fondos simples (solo 1ª y 2 últimas capas grandes) · Fondos estáticos · Sin suavizado · Limitar dibujo a 30 FPS · Sin efectos/shaders de sprite · Sin shake/flash de cámara · Sin scripts de canción · Saltar cutscenes.

## Richard Takeover (Opciones)
Con la opción activada, cada segundo hay un 3 % de probabilidad de que Richard aparezca bailando (video `public/richard/richard.mp4`, con chroma key verde) y pause la canción. Aparece en el fondo, detrás de los personajes, sin oscurecer la pantalla. Al terminar el baile la canción se salta (termina). Solo ocurre entre los 6 s y los últimos 8 s, con 25 s de enfriamiento.

## Song342: finales (Good Ending / Bad Ending), opción "Ending for Mod36"
El pack de Song342 trae dos dificultades extra para la misma canción (se eligen en Freeplay):
- **Good Ending**: no era Javier, era Sonnet.exe (aparece su silueta original).
- **Bad Ending**: siempre fue Javier; flash rojo, "JAVIER" y la canción termina (en Psych además cierra el juego).
La dificultad `36` (normal) no cambia. El script es `scripts/song342Endings.lua` dentro del pack.
Los finales solo aparecen en Freeplay si activas **Ending for Mod36** en Options.

## 6K Mode (Options)
Todas las canciones con 6 flechas por lado (izq, arriba, der, izq, abajo, der). Las notas del chart de 4 teclas se reparten en los 6 carriles sin añadir notas (los acordes usan carriles distintos y se evitan repeticiones del mismo carril). Teclas por defecto `S D F J K L`, cambiables en Options > Controls. Tiene su propio récord.
