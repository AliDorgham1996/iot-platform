# Dev container: every build tool at a pinned version (ADR-0008).
# The host needs only Docker Desktop, VS Code (+ Dev Containers) and, for flashing, PlatformIO.
FROM zricethezav/gitleaks:v8.30.1 AS gitleaks

FROM node:26.14.0-bookworm
ARG PNPM_VERSION=12.26.0
ARG PLATFORMIO_VERSION=6.2.0

# make, C static analysis (cppcheck MISRA addon, clang-tidy) and Python for PlatformIO.
# Debian bookworm packages are fixed by the pinned base image.
RUN apt-get update \
 && apt-get install -y --no-install-recommends make cppcheck clang-tidy python3-venv mosquitto-clients postgresql-client \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@${PNPM_VERSION}

# PlatformIO builds firmware in the container; flashing stays on the host (USB).
RUN python3 -m venv /opt/pio \
 && /opt/pio/bin/pip install --no-cache-dir platformio==${PLATFORMIO_VERSION} \
 && ln -s /opt/pio/bin/pio /usr/local/bin/pio \
 && ln -s /opt/pio/bin/platformio /usr/local/bin/platformio

COPY --from=gitleaks /usr/bin/gitleaks /usr/local/bin/gitleaks

USER node
