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
Tras cambiar archivos, sube `CACHE_VERSION` en `sw.js` para que los móviles descarguen la nueva versión.

## Copias de seguridad
Ajustes → Exportar copia (.json). Para pasar los datos a otro móvil: Restaurar copia.
