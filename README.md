# Text-to-SQL Analytics Assistant

I'm building an assistant that answers business questions about a loan portfolio in plain English. Claude writes the SQL, the app checks it is a single read-only query, and PostgreSQL runs it as a role that can only read the reporting tables. I also measure how often it gets the right answer on a labelled question set.

> Work in progress. This README grows with each milestone.

## Plan

1. Project skeleton, tooling and README outline (this commit)
2. Load the loan book (from my project 4) into a PostgreSQL star schema with a read-only role
3. The assistant: schema-aware prompt, Claude call, SQL guardrails, safe execution
4. Next.js UI, API route and an execution-accuracy evaluation
5. Results, final README and next steps

## Tech stack

| Part       | Tool                                                           |
| ---------- | -------------------------------------------------------------- |
| Language   | TypeScript 6 on Node.js 22                                     |
| UI and API | Next.js 16 (App Router), React 19                              |
| LLM        | Claude API (`@anthropic-ai/sdk`), `claude-opus-5-5` by default |
| Database   | PostgreSQL 17 (local)                                          |
| Tests      | Vitest                                                         |
| Tooling    | Make, ESLint, Prettier                                         |

## Run it locally (so far)

```bash
make setup   # npm ci, and create .env from .env.example
make check   # type check, lint, tests, formatting
make dev     # http://localhost:3000
```
