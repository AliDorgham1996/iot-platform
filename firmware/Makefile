# Firmware targets (same names as every component). Host tests need only a C compiler; the
# board build needs PlatformIO (pio) on the PC where the board is plugged in.
CC ?= cc
BUILD := reports/build
CFLAGS_HOST := -std=c11 -O1 -g -Wall -Wextra -Wpedantic -Wconversion -Wshadow -Werror -Icommon/include -isystem common/third_party/jsmn
SAN := -fsanitize=address,undefined
COMMON_SRC := $(wildcard common/src/*.c)
NODE ?= node

.PHONY: gen gen-check test contract lint build compiledb flash monitor report clean

gen: ## Regenerate common/include/device_type_cfg.h from the device type
	cd .. && $(NODE) firmware/tools/gen-device-type.mjs

gen-check:
	cd .. && $(NODE) firmware/tools/gen-device-type.mjs --check

test: gen-check ## Host unit tests of common/ (sanitizers on), then the contract check
	@if ! command -v $(CC) >/dev/null 2>&1; then echo "firmware: no C compiler ($(CC)); host tests skipped"; exit 0; fi; \
	mkdir -p $(BUILD) reports/fixtures && \
	$(CC) $(CFLAGS_HOST) $(SAN) $(COMMON_SRC) tests/unit/test_main.c -lm -o $(BUILD)/unit && \
	$(BUILD)/unit reports/fixtures && \
	cd .. && $(NODE) firmware/tests/contract/check-fixtures.mjs firmware/reports/fixtures

lint: ## Static analysis: clang-tidy (CERT/bugprone) and cppcheck (MISRA addon) when installed
	@if command -v clang-tidy >/dev/null 2>&1; then \
	  clang-tidy --quiet --warnings-as-errors='*' $(COMMON_SRC) -- -std=c11 -Icommon/include -isystem common/third_party/jsmn; \
	else echo "firmware: clang-tidy not installed, skipped"; fi
	@if command -v cppcheck >/dev/null 2>&1; then \
	  cppcheck --quiet --error-exitcode=1 --std=c11 --enable=warning,style,portability --inline-suppr \
	    --addon=misra --suppressions-list=docs/cppcheck-suppressions.txt --suppress="*:*common/third_party/*" -Icommon/include -Icommon/third_party/jsmn common/src; \
	else echo "firmware: cppcheck not installed, skipped"; fi

build: gen-check ## Build for the ESP32 (needs PlatformIO and ports/esp32/include/site_config.h)
	pio run -e esp32

compiledb: ## compile_commands.json for editor IntelliSense (git-ignored)
	pio run -e esp32 -t compiledb

flash: ## Build and flash over USB (Windows: run in the PlatformIO terminal)
	pio run -e esp32 -t upload

monitor: ## Serial log of the board
	pio device monitor -e esp32

report: test
	@echo "firmware: fixtures in reports/fixtures"

clean:
	rm -rf reports .pio
