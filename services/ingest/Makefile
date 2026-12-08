# Component targets; the root Makefile drives the whole repo.
PKG_DIR := $(CURDIR)
.PHONY: build test lint report clean
build:
	pnpm --dir $(PKG_DIR) run build
test: build
	pnpm --dir $(PKG_DIR) run test
lint:
	pnpm exec eslint $(PKG_DIR) && pnpm --dir $(PKG_DIR) run typecheck
report:
	pnpm --dir $(PKG_DIR) exec vitest run tests/unit --coverage.enabled --coverage.reportsDirectory=reports/coverage
clean:
	rm -rf dist reports
