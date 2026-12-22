# WebReferences

Biblioteca personal de referencias visuales. Web estática con HTML, CSS y JS, sin dependencias.

## Añadir referencias

1. Doble clic en `editor.bat` (necesita Python).
2. Arrastra imágenes, pégalas con Ctrl+V o elígelas. Rellena autor, canal, enlace y etiquetas.
3. **Guardar todo** las guarda en tu PC. **Publicar** las sube a GitHub; en 1 o 2 minutos se ven en la web.

Para editar o eliminar una ficha, púlsala en «Guardadas». Los canales se crean solos al escribir uno nuevo.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `app.js`, `estilo.css` | Muro y ficha |
| `data/referencias.json` | Datos de las fichas |
| `imagenes/<id>/` | Imágenes y miniatura de cada ficha |
| `admin.html`, `admin.js` | Editor (solo guarda en local, con `serve.py`) |
| `serve.py`, `editor.bat` | Servidor local y lanzador |
