FROM node:22-bookworm-slim AS build
WORKDIR /opt/umbra
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test && npm prune --omit=dev
FROM node:22-bookworm-slim
# Patch the base and drop the package managers: the app only needs node.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
  /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
  /usr/local/bin/corepack /usr/local/bin/yarn* /opt/yarn*
WORKDIR /opt/umbra
COPY --from=build /opt/umbra/node_modules node_modules
COPY --from=build /opt/umbra/dist dist
COPY --from=build /opt/umbra/public public
COPY data data
ENV HOST=0.0.0.0
USER node
EXPOSE 3000
CMD ["node","dist/main.js"]
