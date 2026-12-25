# The closed box a project stage runs in, and the gate that is its only way out. See dashboard/docs/0004-run-projects-in-a-closed-box.md.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates python3 python3-pytest \
 && rm -rf /var/lib/apt/lists/* \
 && ln -s python3 /usr/bin/python \
 && npm install -g --no-fund --no-audit @anthropic-ai/claude-code@2.1.355 \
 && npm cache clean --force \
 && mkdir -p /config/projects /work && chown -R node:node /config /work
COPY gate.mjs clean.mjs /opt/
USER node
