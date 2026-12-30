.DEFAULT_GOAL := help
FERRY_ENV ?=
FERRY_ORIGIN ?= https://ferry.vibelab.tools
FERRY_PORT ?= 18080
export FERRY_ENV FERRY_ORIGIN FERRY_PORT

.PHONY: help install set-version check-version dev local proxy types typecheck test test-worker test-client test-extension \
        build worker client extensions clients packages store check deploy secret download-secret remove-download-secret clean

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-22s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Install locked npm and Go dependencies
	npm ci
	cd client && go mod download

set-version: ## Update all release versions with VERSION=X.Y.Z without creating a tag
	node scripts/version.mjs --set "$$VERSION"

check-version: ## Verify that the lockfile, extension and Go client match package.json
	node scripts/version.mjs

node_modules/.package-lock.json: package.json package-lock.json
	npm ci

dev: node_modules/.package-lock.json ## Start the local Worker with hot reload
	npm run dev

local: client node_modules/.package-lock.json ## Run a local Worker and HTTP/SOCKS5 proxy with a temporary token (FERRY_PORT=18080)
	node client/local.mjs

proxy: client ## Start the HTTP/SOCKS5 proxy against FERRY_ORIGIN (FERRY_PORT=18080)
	./build/client/ferry -worker "$$FERRY_ORIGIN" -port "$$FERRY_PORT"

types: node_modules/.package-lock.json ## Generate Worker types
	npm run types

typecheck: node_modules/.package-lock.json ## Generate and check Worker types
	npm run typecheck

test: test-worker test-client test-extension ## Run all tests

test-worker: node_modules/.package-lock.json ## Test the homepage, URL forwarding and access controls
	npm test

test-client: node_modules/.package-lock.json ## Test HTTP, HTTPS, SOCKS5 and download resumption through a local Worker
	cd client && go vet ./...
	node client/local.mjs test

test-extension: ## Test extension consent, link routing and backup validation
	node --test extension/test/*.test.mjs

build: worker client extensions ## Build all components for this machine

worker: node_modules/.package-lock.json ## Type-check and bundle the Worker without deploying
	npm run build -- --env "$$FERRY_ENV"

client: check-version ## Build the native proxy executable
	cd client && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../build/client/ferry .

extensions: check-version ## Package Chrome and Firefox extensions for FERRY_ORIGIN
	npm run build:extensions

store: extensions ## Stage desktop store ZIPs, reviewer source and listing materials without publishing
	@test "$$FERRY_ORIGIN" = https://ferry.vibelab.tools || { echo "Use the official server for the store listing."; exit 1; }
	@test -z "$$(git status --porcelain)" || { echo "Commit or set aside changes before preparing reviewer source."; exit 1; }
	mkdir -p build/store
	git archive --format=zip -o build/store/review-source.zip HEAD Makefile LICENSE NOTICE package.json package-lock.json \
		scripts/version.mjs client/version.go worker/src/privacy.html extension
	cp build/extensions/ferry-chrome.zip build/extensions/ferry-firefox.zip extension/icons/128.png \
		extension/store/README.md extension/store/*.png build/store/

clients: check-version ## Cross-compile macOS, Linux and Windows for amd64 and arm64
	@cd client && set -e; for os in darwin linux windows; do \
		for arch in amd64 arm64; do \
			out=../build/client/ferry-$$os-$$arch; \
			if [ "$$os" = windows ]; then out=$$out.exe; fi; \
			echo "$$out"; \
			CGO_ENABLED=0 GOOS=$$os GOARCH=$$arch go build -trimpath -ldflags="-s -w" -o "$$out" .; \
		done; \
	done

packages: clients extensions ## Build and verify eight release ZIPs and SHA256SUMS
	sh scripts/package.sh

check: test build ## Test and build everything locally

deploy: typecheck ## Install dependencies, check and deploy to your Cloudflare account
	npm run deploy -- --env "$$FERRY_ENV"

secret: node_modules/.package-lock.json ## Set or replace the selected Worker's tunnel token
	./node_modules/.bin/wrangler secret put FERRY_TOKEN --env "$$FERRY_ENV"

download-secret: node_modules/.package-lock.json ## Require or replace the selected Worker's download token
	./node_modules/.bin/wrangler secret put FERRY_DOWNLOAD_TOKEN --env "$$FERRY_ENV"

remove-download-secret: node_modules/.package-lock.json ## Restore anonymous downloads for allowed hosts
	./node_modules/.bin/wrangler secret delete FERRY_DOWNLOAD_TOKEN --env "$$FERRY_ENV"

clean: ## Remove generated bundles, executables and Worker types
	rm -rf build/worker build/client build/extensions build/release build/store
	rm -f worker/worker-configuration.d.ts
