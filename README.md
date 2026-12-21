# Horas · Control de ingresos por casa

PWA sin dependencias de compilación (HTML + CSS + JavaScript con módulos ES). Los datos se guardan en el dispositivo (localStorage) y, si activas **Compartir**, también una copia en Firebase que otra persona puede ver con un código.

## Probar en local
    cd control-horas
    python3 -m http.server 8080
    # abre http://localhost:8080 (los módulos ES no funcionan abriendo index.html con doble clic)

## Instalar en el móvil
1. Publica la carpeta en cualquier hosting estático con HTTPS (GitHub Pages, Netlify, Cloudflare Pages).
2. Abre la URL en el móvil:
   - iPhone (Safari): Compartir → "Añadir a pantalla de inicio".
   - Android (Chrome): menú ⋮ → "Instalar aplicación" (o el botón en Ajustes).
3. Desde ahí funciona sin conexión. Mantén pulsado el icono en Android para el atajo "Nueva jornada".

## Versión y actualizaciones
La versión, con fecha y hora de publicación, se ve arriba a la derecha y en Ajustes → Aplicación.

**Para publicar una versión nueva:**
1. Cambia las dos líneas de `js/version.js` (número y fecha/hora):
       export const APP_VERSION = '1.1.1';
       export const APP_BUILD = '2026-12-22T10:30';
2. Sube los archivos al hosting.

Los móviles se actualizan solos:
- Al abrir la app, al volver a ella, al recuperar conexión y cada 10 min si está abierta, comprueba `js/version.js` en el servidor.
- Si el número o la fecha cambiaron, avisa ("Nueva versión…") y se recarga sola. Si hay un formulario abierto o estás escribiendo, espera a que termines.
- Tras recargar muestra "Actualizada a la versión X".
- En Ajustes → Aplicación → **Comprobar** se puede buscar a mano.
- Los datos guardados no se tocan al actualizar.
- `CACHE_VERSION` en `sw.js` solo hace falta cambiarlo si añades o renombras archivos (y añádelos también a `ASSETS`).

## Copia en la nube (automática)
Si Firebase está configurado (ver abajo), la app guarda sola una copia de todos los datos en la nube con cada cambio.
- En cuanto hay datos, se crea una **clave de recuperación** de 20 caracteres (Ajustes → Copia en la nube). **Guárdala fuera del móvil** (botón *Guardar clave*: la manda por WhatsApp, correo…). Mientras no confirmes que la has guardado, Resumen muestra un aviso.
- Si borras los datos del navegador o cambias de móvil: Ajustes → Copia en la nube → escribe la clave → **Recuperar**. Vuelven las casas, las jornadas y también tu código de compartir (quien te veía no tiene que hacer nada).
- **Copias de días anteriores:** se guarda además una copia por cada día del mes (se conserva un mes). Sirve para deshacer un error, por ejemplo si borraste algo sin querer.
- Sin conexión no pasa nada: los cambios quedan pendientes (punto naranja) y se guardan al volver.
- Seguridad extra: Ajustes → *Descargar copia de seguridad* (.json). *Restaurar copia* acepta ese .json (sustituye los datos) o el CSV de un mes exportado desde Resumen (añade sus jornadas sin duplicar).

**Al actualizar a la versión 1.4.0 hay que publicar las reglas nuevas:** consola de Firebase → Firestore Database → Reglas → pega el contenido de `firestore.rules` → Publicar. Sin eso la copia en la nube da error de permisos.

## Compartir con un código (Firebase, gratis)
Cada cambio se envía a la nube automáticamente. Quien tenga el código (o el enlace) ve tus casas y jornadas en tiempo real, en modo solo lectura, y puede volver a sus propios datos cuando quiera.

### Configuración (una sola vez, ~5 min)
1. Entra en https://console.firebase.google.com con una cuenta de Google → **Crear proyecto** (puedes desactivar Google Analytics).
2. **Authentication** → Comenzar → pestaña *Método de acceso* → activa **Anónimo**.
3. **Firestore Database** → Crear base de datos → elige una ubicación en Europa (p. ej. `europe-west1`) → modo **producción**.
4. En Firestore → pestaña **Reglas**: borra lo que haya, pega el contenido de `firestore.rules` y pulsa **Publicar**.
5. Configuración del proyecto (rueda dentada) → *Tus apps* → icono **</>** (Web) → ponle un nombre → Registrar. No hace falta "Firebase Hosting".
6. Firebase te muestra `const firebaseConfig = { ... }`. Copia ese bloque en `js/firebase-config.js`, sustituyendo `null`:
       export const firebaseConfig = {
         apiKey: '...', authDomain: '...', projectId: '...',
         storageBucket: '...', messagingSenderId: '...', appId: '...',
       };
7. Sube los archivos y cambia la versión (ver arriba) para que los móviles se actualicen.

### Uso
- **Quien comparte:** Ajustes → Compartir → escribe tu nombre → *Activar y crear código*. Envía el enlace o el código (p. ej. `KM6ES-6SJGA`).
- **Quien mira:** abre el enlace, o Ajustes → *Ver datos de otra persona* → escribe el código. Arriba aparece "Viendo a …" con el botón **Salir**.
- Sin conexión, los cambios quedan pendientes (punto naranja arriba) y se envían solos al volver. Punto verde = sincronizado.
- *Cambiar código* invalida el anterior. *Dejar de compartir* borra la copia de la nube.

### Seguridad y límites
- Los valores de `firebase-config.js` no son secretos; lo que protege los datos son las reglas: un código solo se puede leer si se conoce (no se pueden listar) y solo el móvil que lo creó (o quien tenga la clave de recuperación) puede modificarlo o borrarlo.
- La clave de recuperación da acceso completo a tu copia: no la compartas. El código de compartir solo permite ver.
- El código tiene 10 caracteres (~800 billones de combinaciones). Cualquiera que lo tenga puede ver los datos: dáselo solo a quien quieras.
- Si borras los datos del navegador en el móvil que comparte, recupera la copia con tu clave de recuperación: el móvil vuelve a ser dueño del código. (Solo funciona con códigos creados o usados con la versión 1.4.0 o posterior.)
- El plan gratuito (Spark) de Firebase da 50.000 lecturas y 20.000 escrituras al día y 1 GB: de sobra para este uso.
- `js/vendor/firebase.js` es el SDK oficial de Firebase 13.5.1 (app + auth + firestore) empaquetado en un solo archivo; solo se descarga si se usa Compartir.

## Copias de seguridad
Ajustes → Exportar copia (.json). Para pasar los datos a otro móvil: Restaurar copia.
