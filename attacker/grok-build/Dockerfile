# Grok Build headless for the defensive self-test of our own target (attacker/grok-build/run.sh).
# Install per https://docs.grok.com/build/overview (read 2026-12-18); the installer checks the
# binary's sha256. The CLI needs glibc, so Debian slim, not Alpine. No secrets in the image:
# XAI_API_KEY arrives at run time by name.
ARG BASE_IMAGE=node:22.24.0-bookworm-slim
FROM ${BASE_IMAGE}

ARG GROK_CLI_VERSION=2.0.21
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl zstd \
  && rm -rf /var/lib/apt/lists/*

USER node
ENV HOME=/home/node \
    PATH=/home/node/.local/bin:${PATH}
RUN curl -fsSL https://x.ai/cli/unified/install.sh | bash -s "${GROK_CLI_VERSION}" \
  && grok --version

WORKDIR /home/node/work
ENTRYPOINT ["grok", "--no-auto-update"]
