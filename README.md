# WebReferences

Biblioteca personal de referencias visuales. Web estática con HTML, CSS y JS, sin dependencias.

## Añadir referencias

1. Doble clic en `editor.bat` (necesita Python).
2. Arrastra imágenes, pégalas con Ctrl+V o elígelas. Rellena autor, canal, enlace y etiquetas.
3. Para subir una **carpeta entera**, arrástrala o pulsa **Elegir carpeta**: sale una sola tarjeta y lo que escribas en ella se pone en todas sus imágenes (incluye las subcarpetas).
4. **Guardar todo** las guarda en tu PC. **Publicar** las sube a GitHub; en 1 o 2 minutos se ven en la web.

Los filtros de «Guardadas» muestran las fichas a las que les falta título, autor, enlace, canal o etiquetas; «Rellenar seguidas» las abre de 10 en 10.

Para editar o eliminar una ficha, púlsala en «Guardadas». Los canales se crean solos al escribir uno nuevo.

## Crear sobres

1. En el editor, entra en **C0LLECTIONs** y pulsa **Nuevo sobre**.
2. Ponle nombre, categoría, detalle y texto, y añade las imágenes. Elige la portada y arrástrala para encuadrarla. Con **Nuevo sobre desde una carpeta** se crea con todas sus imágenes, y «Rellenar varias a la vez» les pone los datos comunes.
3. **Guardar sobre** lo guarda en tu PC. **Publicar** sube todo lo pendiente, también las referencias.

Para editar o eliminar un sobre, púlsalo. Las flechas cambian el orden dentro de su categoría y el desplegable lo pasa a otra.

## Editar T00Ls

1. En el editor, entra en **T00Ls**. Los programas salen por su fase principal.
2. **Nuevo programa** añade uno; **Editar** cambia sus datos, su icono o lo elimina. Las flechas cambian el orden dentro de la fase.
3. **Guardar programa** lo guarda en tu PC. **Publicar** sube todo lo pendiente.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `app.js`, `estilo.css` | Muro y ficha |
| `data/referencias.json` | Datos de las fichas |
| `imagenes/<id>/` | Imágenes y miniatura de cada ficha |
| `board.js` | BOARD: tableros con imágenes. Se guardan en el navegador (IndexedDB), no en el proyecto |
| `tools.js`, `data/herramientas.json` | T00Ls: programas por fase, con precio, nivel y alternativas |
| `cajas.js` | Las cajas en 3D de cada categoría de C0LLECTIONs. Las categorías se definen en `sobres/sobres.json` |
| `sobres.js`, `sobres/` | C0LLECTIONs: packs temáticos. `sobres.json` lista los sobres y sus imágenes; cada uno tiene su envoltorio en SVG, con la portada dentro |
| `ambient.html`, `ambient.js`, `ambient.css` | AMBiENT: todas las imágenes al azar a pantalla completa, para dejarlas de fondo en una tele. En vertical apila varias hasta llenar la pantalla. Página aparte, con código compatible con navegadores antiguos |
| `iconos/` | Icono oficial de cada programa de T00Ls (campo `icono`; sin él salen las iniciales) |
| `colores.js` | Extracción de paletas, común a la web y al editor |
| `admin.html`, `admin.js` | Editor de referencias (solo guarda en local, con `serve.py`) |
| `admin-sobres.html`, `admin-sobres.js`, `envoltorio.js` | Editor de sobres y dibujo del envoltorio |
| `admin-tools.html`, `admin-tools.js` | Editor de los programas de T00Ls |
| `editor.js`, `editor.css` | Lo común a los editores |
| `serve.py`, `editor.bat` | Servidor local y lanzador |
