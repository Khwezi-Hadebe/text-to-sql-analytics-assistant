# Text-to-SQL Analytics Assistant. Run `make help` for the list of commands.
SHELL := /bin/bash
DB_NAME ?= text_to_sql_analytics_assistant

.DEFAULT_GOAL := help
.PHONY: help setup db download load ask eval eval-gold dev build test lint format typecheck check

help: ## List the available commands
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

setup: ## Install node packages and create .env from .env.example
	npm ci
	@test -f .env || (cp .env.example .env && echo "Created .env: fill in the blanks")

db: ## Create the local PostgreSQL database if it does not exist
	@psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$(DB_NAME)'" | grep -q 1 \
		|| (createdb $(DB_NAME) && echo "Created database $(DB_NAME)")

download: ## Download the Lending Club CSV (1.6 GB) into data/raw, checksum-verified
	npx tsx scripts/download-data.ts

load: db ## Build the mart schema and the read-only role from the CSV (a few minutes)
	npx tsx scripts/load-warehouse.ts

ask: ## Ask one question from the terminal: make ask Q="..."
	npx tsx scripts/ask.ts "$(Q)"

eval-gold: ## Check every gold query in the question set runs (no API key needed)
	npx tsx scripts/eval.ts --gold-only

eval: ## Full execution-accuracy evaluation against Claude (needs ANTHROPIC_API_KEY)
	npx tsx scripts/eval.ts

dev: ## Run the web app on http://localhost:3000
	npm run dev

build: ## Production build of the web app
	npm run build

test: ## Run the test suite
	npm test

lint: ## ESLint
	npm run lint

format: ## Format every file with Prettier
	npm run format

typecheck: ## TypeScript type check
	npm run typecheck

check: typecheck lint test ## Type check, lint and test
	npm run format:check
