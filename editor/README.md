# Flow · editor de artículos de LinkedIn

Lo mínimo: una clave para entrar y un editor para preparar un artículo de LinkedIn.

- **Título** con contador (LinkedIn recomienda no pasar de 150 caracteres).
- **Texto** con el formato que admite el editor de artículos de LinkedIn: normal, título, subtítulo,
  negrita, cursiva, subrayado, tachado, listas, citas, enlaces, separador e **imágenes en medio del texto**
  (botón, pegar o arrastrar). Al pegar desde Word o Google Docs se limpia lo que LinkedIn no admite.
- **Portada** a 1920 × 1080 (16:9): se encuadra arrastrando y con zoom, y avisa si la foto es pequeña.
- **Hashtags**.
- **Llevar a LinkedIn**: copiar título, copiar artículo (con formato, para pegar en *Escribir artículo*),
  descargar la portada y copiar como publicación (texto con negritas/cursivas Unicode y hashtags, para un post).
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

## Railway

Servicio aparte, sin tocar el Flow anterior: origen este repositorio, *Root Directory* `editor`,
arranque `npm start`, comprobación de salud `/salud`, un volumen montado en `/data` y la variable `CLAVE`.
