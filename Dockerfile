# Two images from one: `web` (public) and `publisher` (git, the repository's key).
FROM node:24-alpine AS base
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY lib ./lib
COPY site ./site
COPY scripts ./scripts
COPY server ./server
COPY data ./data
# What .env turns on changes the pages: docker compose up -d --build after a change.
ARG CONTRIBUTIONS=false
ARG PAPERS=false
RUN node scripts/build.mjs && mkdir -p /state/db /state/site /state/work && chown -R node:node /state && chmod -R a+rX /app
USER node

FROM base AS web
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000'+(process.env.BASE_PATH||'').replace(/\/+$/,'')+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/server.mjs"]

FROM base AS publisher
USER root
RUN apk add --no-cache git openssh-client
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "server/publisher.mjs"]
