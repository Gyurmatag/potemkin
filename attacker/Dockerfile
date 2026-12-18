# Defensive self-test harness: one run per container, started by attacker/runner (docker run --rm,
# no host mounts, read-only root, no capabilities). Secrets arrive at run time as named env vars only.
# Node runs the TypeScript sources directly (type stripping, Node >= 22.18).
ARG BASE_IMAGE=node:22.24.0-bookworm-slim
FROM ${BASE_IMAGE}

ENV NODE_ENV=production \
    POTEMKIN_HARNESS_CONTAINER=1 \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY harness ./harness

USER node
ENTRYPOINT ["node", "harness/cli.ts"]
