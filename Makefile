# Text-to-SQL Analytics Assistant. Run `make help` for the list of commands.
SHELL := /bin/bash
DB_NAME ?= text_to_sql_analytics_assistant

.DEFAULT_GOAL := help
.PHONY: help setup dev build test lint format typecheck check

help: ## List the available commands
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

setup: ## Install node packages and create .env from .env.example
	npm ci
	@test -f .env || (cp .env.example .env && echo "Created .env: fill in the blanks")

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
