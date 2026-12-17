FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY index.html vite.config.js ./
COPY games ./games
COPY bots ./bots
COPY public ./public
COPY server ./server
COPY shared ./shared
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/games ./games
COPY --from=build /app/bots ./bots
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared

USER node
EXPOSE 4186
CMD ["node", "server/index.js"]
