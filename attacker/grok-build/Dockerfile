# Defensive self-test only: Grok Build CLI in an isolated container (no host mounts).
# https://docs.grok.com/build/cli/headless-scripting (read 2026-12-18)
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates bash \
  && rm -rf /var/lib/apt/lists/*

ENV PATH="/root/.local/bin:${PATH}"
RUN curl -fsSL https://x.ai/cli/unified/install.sh | bash

WORKDIR /work
ENTRYPOINT ["grok"]