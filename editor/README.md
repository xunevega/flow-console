# Flow · editor de artículos de LinkedIn

Lo mínimo: una clave para entrar y un editor para preparar un artículo de LinkedIn.

- **Título** con contador (LinkedIn recomienda no pasar de 150 caracteres).
- **Texto** con el formato que admite el editor de artículos de LinkedIn: normal, título, subtítulo,
  negrita, cursiva, subrayado, tachado, listas, citas, enlaces, separador e **imágenes en medio del texto**
  (botón, pegar o arrastrar). Al pegar desde Word o Google Docs se limpia lo que LinkedIn no admite.
- **Portada** a 1920 × 1080 (16:9): se encuadra arrastrando y con zoom, y avisa si la foto es pequeña.
- **Hashtags**.
- **Publicar en LinkedIn**: LinkedIn no tiene API para artículos, así que un robot con navegador en el
  servidor (`robot.mjs`, Playwright) abre *Escribir artículo*, pega título, texto y portada, pone los hashtags
  y **se para** para que lo revises; publica cuando confirmas. La primera vez entras en LinkedIn desde la
  ventana en directo de Flow (tú escribes la contraseña; solo se guarda la sesión, en `DATA_DIR/navegador`).
- **A mano**, por si el robot falla: copiar título, copiar artículo y descargar portada.
- Se guarda solo cada vez que escribes, con copia en el navegador por si se corta la conexión.

Sin base de datos: los artículos van en `articulos.json` y las imágenes en `imagenes/`, dentro de `DATA_DIR`.

## Probar en local

```bash
cd editor
npm install
CLAVE=lo-que-quieras npm start     # http://localhost:3000
npm test
```

## Variables

| Variable   | Para qué |
|------------|----------|
| `CLAVE`    | Contraseña para entrar (obligatoria). Cambiarla cierra todas las sesiones. |
| `DATA_DIR` | Carpeta de datos. Por defecto `/data` si existe (volumen de Railway) o `editor/datos`. |
| `PORT`     | Puerto (Railway lo pone solo). |
| `ROBOT_CHROMIUM` | Solo en local: ruta a un Chromium si no usas el de Playwright. |
| `ROBOT_LINKEDIN_URL` | Solo para pruebas: un LinkedIn simulado. |

## Railway

Servicio `flow-editor`: origen este repositorio, *Root Directory* `editor` (se construye con el `Dockerfile`,
que trae el navegador), comprobación de salud `/salud`, un volumen montado en `/data` y la variable `CLAVE`.
