# Single task runner for the whole repo (ADR-0008). Same targets in every component.
# Runs inside the dev container (or any shell with Node 26, pnpm 12, Docker and make).

SHELL := /bin/sh
COMPOSE := docker compose --env-file .env -f infra/compose/compose.yaml
GITLEAKS_IMAGE := zricethezav/gitleaks:v8.30.1
SYFT_IMAGE := anchore/syft:v1.57.2

.PHONY: help setup env up down ps logs build test test-integration lint report trace sbom licenses secrets clean

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-18s %s\n", $$1, $$2}'

setup: ## Install pinned dependencies and the git pre-commit hook
	pnpm install --frozen-lockfile
	git config core.hooksPath .githooks

env: ## Create .env from .env.example with random secrets (never overwrites)
	node tools/gen-env.mjs

up: env ## Start the Compose stack and wait until it is healthy
	$(COMPOSE) up -d --build --wait --wait-timeout 180

down: ## Stop the stack (data volumes are kept)
	$(COMPOSE) down

ps: ## Show stack status
	$(COMPOSE) ps

logs: ## Follow logs (S=service to filter, e.g. make logs S=simulator)
	$(COMPOSE) logs -f --tail 50 $(S)

build: ## Build every TypeScript package
	pnpm -r run build

test: build ## Unit tests for every component (and repo tools)
	pnpm run test
	$(MAKE) -C firmware test

test-integration: build ## End-to-end checks against the running stack (needs make up)
	pnpm --filter @iotp/e2e run test:e2e

lint: build ## ESLint + type checks (+ firmware static analysis)
	pnpm run lint
	$(MAKE) -C firmware lint

report: build ## Unit tests with coverage into <component>/reports/
	pnpm -r --filter ./contracts --filter ./device-types --filter "./services/*" exec vitest run tests/unit --coverage.enabled --coverage.reporter=text-summary --coverage.reporter=html --coverage.reportsDirectory=reports/coverage

trace: ## Regenerate docs/traceability/matrix.md
	node tools/trace.mjs

sbom: ## CycloneDX SBOM of the repo into reports/sbom.cdx.json
	mkdir -p reports
	docker run --rm -v "$(CURDIR):/src:ro" $(SYFT_IMAGE) dir:/src -q -o cyclonedx-json > reports/sbom.cdx.json
	@echo "SBOM written to reports/sbom.cdx.json"

licenses: ## Fail on production dependencies with a licence outside the allow-list
	node tools/license-check.mjs

secrets: ## Scan the working tree and history for secrets (gitleaks)
	docker run --rm -v "$(CURDIR):/repo:ro" $(GITLEAKS_IMAGE) git /repo --redact --no-banner

clean: ## Remove build output and reports (not Docker volumes)
	rm -rf firmware/reports firmware/.pio contracts/dist device-types/dist services/*/dist reports */reports services/*/reports
