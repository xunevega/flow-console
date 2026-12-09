# Navegador incluido: el robot publica los artículos en LinkedIn con Chromium.
# La versión de la imagen tiene que ser la misma que la de "playwright" en package.json.
FROM mcr.microsoft.com/playwright:v1.65.2-noble
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
CMD ["node", "server.mjs"]
