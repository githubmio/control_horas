# Horas · Control de ingresos por casa

PWA sin dependencias (HTML + CSS + JavaScript con módulos ES). Los datos se guardan solo en el dispositivo (localStorage).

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

## Actualizar
La app se actualiza sola: sube los archivos nuevos al hosting y listo.
- Con conexión, cada vez que se abre pide al servidor la última versión (si la red tarda más de 3 s, usa la copia guardada).
- Si estaba abierta en segundo plano más de 30 min, se recarga sola al volver (nunca con un formulario abierto).
- Los datos guardados no se tocan al actualizar.
- `CACHE_VERSION` en `sw.js` solo hace falta cambiarlo si añades o renombras archivos (y añádelos también a `ASSETS`).

## Copias de seguridad
Ajustes → Exportar copia (.json). Para pasar los datos a otro móvil: Restaurar copia.
