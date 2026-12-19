# The API as a plain container. Hosting on Vercel does not use this file.
FROM node:24-slim AS build
WORKDIR /repo
RUN npm install --global pnpm@12.9.0
COPY . .
RUN pnpm install --frozen-lockfile --filter @parity/api...
RUN pnpm --filter @parity/api... run build
RUN pnpm --filter @parity/api deploy --prod --legacy /out

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out .
USER node
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]
