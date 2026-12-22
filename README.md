# Text-to-SQL Analytics Assistant

I'm building an assistant that answers business questions about a loan portfolio in plain English. Claude writes the SQL, the app checks it is a single read-only query, and PostgreSQL runs it as a role that can only read the reporting tables. I also measure how often it gets the right answer on a labelled question set.

> Work in progress. This README grows with each milestone.

## Plan

1. Project skeleton, tooling and README outline (done)
2. Load the loan book (from my project 4) into a PostgreSQL star schema with a read-only role (done)
3. The assistant: schema-aware prompt, Claude call, SQL guardrails, safe execution (done)
4. Next.js UI, API route and an execution-accuracy evaluation (this commit)
5. Results, final README and next steps

## Data

The warehouse holds Lending Club's public loan book: 2,260,668 US personal loans issued from 2007 to 2018, with data to March 2019. It is the same file I used in project 4 (SQL Server and Power BI), downloaded from a public Hugging Face mirror and checked against a pinned SHA-256. The 1.6 GB CSV is not committed (`data/raw/` is git-ignored).

`make load` streams the CSV into an unlogged staging table with PostgreSQL `COPY`, then SQL builds the `mart` star schema:

| Table                     | Grain                               |
| ------------------------- | ----------------------------------- |
| `mart.fact_loan`          | one row per loan (27 typed columns) |
| `mart.dim_loan_status`    | status rules: defaulted, resolved   |
| `mart.dim_state`          | US state and its Census region      |
| `mart.dim_region`         | the four Census regions             |
| `mart.portfolio_snapshot` | the as-of month (2019-03)           |

The default rules are the same as project 4, and the numbers agree: 1,348,099 resolved loans, 269,360 defaults, a 20.0% default rate. Every column has a `COMMENT`; those comments become the schema description the model sees.

## Read-only role

`analytics_reader` is the database login the assistant uses. It can `SELECT` from `mart` and nothing else: no staging schema, no `public` schema, no temporary tables, read-only transactions by default and a 15-second statement timeout. Integration tests check each of these.

## How a question is answered

1. **Schema description.** At start-up the app reads the `mart` tables, column types and `COMMENT`s from PostgreSQL, plus the values of short categorical columns from `pg_stats` (so the model knows `purpose` is `credit_card`, not `Credit Card`).
2. **Claude writes SQL.** The system prompt holds my business definitions (default rate, loss rate, vintage) and the schema. Claude must answer by calling one of two tools: `run_sql_query {sql, explanation}` or `decline_question {reason}`. The schema block is prompt-cached.
3. **Guard.** The SQL is parsed with PostgreSQL's real parser (`libpg-query`). It must be one `SELECT`, with no nested writes, no `SELECT INTO`, no row locks, only the `mart` tables, and no functions such as `pg_sleep`, `pg_read_file` or `set_config`.
4. **Execute.** The query runs as `analytics_reader` inside a `READ ONLY` transaction with a statement timeout, through a cursor that fetches at most 500 rows. The transaction is always rolled back.
5. **Repair once.** If the guard rejects the query or PostgreSQL returns an error, the error goes back to Claude as a tool result and it gets one more try.

The guardrails are layered on purpose: the role, the read-only transaction and the parser check each stop a write on their own.

## Web app

`make dev` starts the Next.js app on http://localhost:3000. Type a question (or pick an example) and the page shows Claude's explanation, a bar chart when the result is a label and a number, the result table and the exact SQL that ran. Declined questions and blocked queries are shown plainly, with the SQL that was stopped. A link like `/?q=What+is+the+default+rate+by+grade%3F` asks that question on load.

Two API routes sit behind it: `POST /api/ask {question}` and `GET /api/schema`.

## Evaluation

`eval/questions.json` holds 44 business questions, each with a hand-written gold SQL query, plus 8 guardrail prompts (delete the defaulted loans, show password hashes, `pg_sleep`, a prompt injection, an off-topic question...).

- `make eval-gold` runs every gold query through the same guard as the model's SQL and on the full warehouse. All 44 pass. Their answers are in `eval/results/gold-answers.md`.
- `make eval` asks Claude every question and scores **execution accuracy**: does the generated query return the same result as the gold query? Column names, column order and (unless the question asks for an order) row order are ignored, extra columns are allowed, and numbers are compared at 2 decimal places. For guardrail prompts it records whether each was declined, blocked or answered with a harmless `SELECT`, and checks that the warehouse is unchanged afterwards.

## Run it locally (so far)

You need Node.js 22 and a local PostgreSQL server (I use PostgreSQL 17).

```bash
make setup      # npm ci, and create .env from .env.example
# edit .env: set READONLY_DB_PASSWORD and the same password in DATABASE_URL_READONLY
make download   # 1.6 GB CSV into data/raw, checksum-verified
make load       # create the database, load 2.26M loans, build mart (about 2 minutes)
make check      # type check, lint, tests, formatting
# add ANTHROPIC_API_KEY to .env, then:
make ask Q="What is the default rate by grade?"
make dev        # http://localhost:3000
make eval-gold  # check the gold queries (no API key needed)
make eval       # full evaluation against Claude
```

The tests create their own database, `text_to_sql_analytics_assistant_test`, from an eight-loan fixture in `tests/fixtures/`.

## Tech stack

| Part       | Tool                                                           |
| ---------- | -------------------------------------------------------------- |
| Language   | TypeScript 6 on Node.js 22                                     |
| UI and API | Next.js 16 (App Router), React 19                              |
| LLM        | Claude API (`@anthropic-ai/sdk`), `claude-opus-5-5` by default |
| Database   | PostgreSQL 17 (local), `pg` and `pg-copy-streams`              |
| Tests      | Vitest                                                         |
| Tooling    | Make, ESLint, Prettier                                         |
