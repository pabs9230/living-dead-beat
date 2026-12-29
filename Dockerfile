FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
COPY shared/package.json shared/
RUN npm ci
COPY . .
# The gateway serves the page and the socket on the same host.
RUN VITE_WS_URL=/ws npm run build:client && npm run build:server
RUN npm prune --omit=dev

FROM caddy:2-alpine AS client
COPY --from=build /app/client/dist /usr/share/caddy

FROM node:22-slim AS server
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server/dist ./server/dist
RUN mkdir server/dist/server/data && chown node:node server/dist/server/data
USER node
EXPOSE 4041
CMD ["node", "server/dist/server/src/index.js"]
