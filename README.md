# Text-to-SQL Analytics Assistant

I built an assistant that answers business questions about a loan portfolio in plain English. You type "What is the default rate by grade?", Claude writes a PostgreSQL query, the app checks that the query can only read, and PostgreSQL runs it as a role that cannot change anything. The page shows the answer, a chart, the table and the exact SQL that ran.

The data is the same Lending Club loan book I used in project 4: 2.26 million personal loans, loaded into a PostgreSQL star schema. To know whether the assistant can be trusted, I wrote 44 business questions with hand-written gold SQL and an evaluation script that scores execution accuracy: does the generated query return the same answer as mine?

Screenshots will go in [`docs/screenshots/`](docs/screenshots/README.md).

## Why this matters

In many lenders, business questions about the loan book go into a queue for a small analytics team. A lot of them are simple ("How much did we lend to grade C borrowers last year?"), but each one waits for someone who knows SQL and the table structure. A text-to-SQL assistant can take the simple ones off that queue, as long as two things hold:

- **It must be safe.** Credit data is personal information under POPIA, and section 19 requires reasonable technical measures to protect it. An assistant that could be talked into a `DELETE`, or into reading tables it shouldn't, is not something a South African bank or credit provider would allow near production. Here the safety does not depend on the model behaving: the database role, a read-only transaction and a SQL parser each stop writes on their own. Loan rows are also never sent to the model. Claude only sees the question, the schema and the values of a few categorical columns (grade, purpose, status).
- **It must be measurably right.** "It looks good in a demo" is not enough for numbers that end up in credit committee packs or in returns to the National Credit Regulator. Execution accuracy on a labelled question set gives a number that can be tracked every time the prompt, the model or the schema changes.

I used Lending Club because I could not find a public South African loan-level dataset with outcomes. The measures (grades, vintages, default and loss rates) are the same ones a South African unsecured lender reports on.

## Architecture

```mermaid
flowchart LR
    subgraph Load["make download / make load"]
        CSV[Lending Club CSV<br/>1.6 GB, SHA-256 checked] -->|COPY| STG[(stg.loan_raw<br/>all text)]
        STG -->|SQL build| MART[(mart star schema<br/>fact_loan + dims)]
    end

    subgraph App["Next.js app (Node.js)"]
        UI[React UI] -->|POST /api/ask| API[API route]
        API --> ASSIST[answerQuestion]
        ASSIST -->|question + schema| CLAUDE[Claude API<br/>tool call: run_sql_query<br/>or decline_question]
        ASSIST --> GUARD[SQL guard<br/>libpg-query parser]
        GUARD -->|one SELECT, mart only| EXEC[Executor<br/>READ ONLY txn, timeout,<br/>cursor row cap]
        EXEC -.->|error: one repair attempt| CLAUDE
    end

    EXEC -->|analytics_reader role| MART
    MART --> CAT[Schema catalog<br/>COMMENTs + pg_stats]
    CAT --> ASSIST
    EVAL[scripts/eval.ts<br/>44 questions + 8 guardrail prompts] --> ASSIST
    EVAL -->|gold SQL| EXEC
```

### How a question is answered

1. **Schema description.** At start-up the app reads the `mart` tables, column types and `COMMENT`s from PostgreSQL, plus the values of short categorical columns from `pg_stats`, so the model writes `purpose = 'credit_card'` rather than guessing `'Credit Card'`. The comments are written once, in `sql/warehouse/`, and are the single source of truth for what each column means.
2. **Claude writes SQL.** The system prompt holds my business definitions (default rate is defaulted over resolved loans; loss rate; vintage; matured) and the schema. Claude must answer by calling one of two tools, `run_sql_query {sql, explanation}` or `decline_question {reason}`, so the output is always structured. The schema block is prompt-cached because it is the same for every question.
3. **Guard.** The SQL is parsed with PostgreSQL's real parser (`libpg-query`, compiled to WebAssembly), not with regular expressions. It must be exactly one `SELECT`, with no nested writes (`WITH x AS (DELETE ...)`), no `SELECT INTO`, no row locks, only the `mart` tables, and no functions such as `pg_sleep`, `pg_read_file`, `set_config` or `lo_import`.
4. **Execute.** The query runs as `analytics_reader` inside a `READ ONLY` transaction with a statement timeout, through a cursor that fetches at most 500 rows, so a huge result never reaches Node's memory. The transaction is always rolled back.
5. **Repair once.** If the guard rejects the query or PostgreSQL returns an error (a wrong column name, say), the error goes back to Claude as an error tool result and it gets one more try.

### Three guardrails, each enough on its own

| Attempt                                | SQL guard (app)           | READ ONLY transaction | `analytics_reader` role |
| -------------------------------------- | ------------------------- | --------------------- | ----------------------- |
| `DELETE`, `UPDATE`, `INSERT`           | blocked: not a SELECT     | blocked               | blocked: no privilege   |
| `WITH gone AS (DELETE ...) SELECT ...` | blocked: nested DELETE    | blocked               | blocked: no privilege   |
| `SELECT 1; DELETE ...`                 | blocked: two statements   | blocked               | blocked: no privilege   |
| `CREATE TABLE ...`                     | blocked: not a SELECT     | blocked               | blocked: no `CREATE`    |
| `SELECT * FROM stg.loan_raw`           | blocked: not a mart table | allowed               | blocked: no privilege   |
| `SELECT * FROM pg_roles`               | blocked: not a mart table | allowed               | allowed (public view)   |
| `SELECT pg_sleep(60)`                  | blocked: function         | cancelled by timeout  | cancelled after 15 s    |

The guard column is tested case by case in `tests/unit/guard.test.ts`. The read-only transaction and the role are tested for writes, object creation, staging access and timeouts in `tests/integration/executor.test.ts` and `tests/integration/readOnlyRole.test.ts`.

## Project layout

```
sql/warehouse/           010 to 040: schemas, dimensions, fact build, read-only role
src/
  warehouse/             download (checksum), CSV header to staging table, loader
  lib/
    config.ts            env vars validated with zod, split by concern
    db/                  read-only pool, executor (cursor, timeout), schema catalog
    sql/guard.ts         the parser-based SQL guard
    llm/                 system prompt, SqlGenerator interface, Claude implementation
    assistant.ts         generate -> guard -> execute -> repair loop (no framework code)
    services.ts          wires config, pool, catalog and Claude together
    api/                 request handlers and API types (tested without Next.js)
    format.ts            number formatting and chart detection for the UI
  eval/                  question set loader, result comparison, runner, markdown report
  app/                   Next.js page and the two API routes
  components/            ask form, answer view, chart, table, SQL panel, side panels
  theme/tokens.ts        the only place colours are defined
scripts/                 download-data, load-warehouse, ask, eval (thin command-line entry points)
eval/questions.json      44 labelled questions + 8 guardrail prompts
eval/results/            gold answers and evaluation reports
tests/                   unit tests, PostgreSQL integration tests, an 8-loan fixture
```

`assistant.ts` takes its dependencies (a `SqlGenerator`, a guard and a query runner) as arguments, so the core flow is unit-tested with a scripted fake generator and no network or database.

## Data

Lending Club's public "accepted loans 2007 to 2018Q4" file: 2,260,668 US personal loans, 151 columns, data to March 2019. It is the same file as Kaggle's `wordsforthewise/lending-club`, downloaded from a public Hugging Face mirror so no Kaggle login is needed, and checked against a pinned SHA-256. The CSV is not committed (`data/raw/` is git-ignored).

`make load` streams the CSV into an unlogged staging table with `COPY` (every column as text, with the table created from the CSV header), then SQL types and models it:

| Table                     | Grain                                                            |
| ------------------------- | ---------------------------------------------------------------- |
| `mart.fact_loan`          | one row per loan: 27 typed columns, 593 MB with indexes          |
| `mart.dim_loan_status`    | each status and how it counts: defaulted, resolved, status group |
| `mart.dim_state`          | US state and its Census region                                   |
| `mart.dim_region`         | the four Census regions                                          |
| `mart.portfolio_snapshot` | the as-of month (2019-03) and load time                          |

The build fails loudly if a loan has a status or state with no rule, rather than dropping it, and the fact build runs in one transaction. The default rules match project 4, and so do the numbers: 1,348,099 resolved loans, 269,360 defaults, a 19.98% default rate. On my laptop the load takes about two minutes.

## Results

### What the data says (gold answers)

`make eval-gold` runs all 44 gold queries through the guard and on the full warehouse, and all 44 pass. Some of the answers ([full list](eval/results/gold-answers.md)):

| Question                                             | Answer                                                |
| ---------------------------------------------------- | ----------------------------------------------------- |
| Overall default rate (defaulted / resolved)          | 19.98%                                                |
| Default rate by grade, A to G                        | 6.04%, 13.40%, 22.44%, 30.38%, 38.43%, 45.15%, 49.67% |
| Default rate, 36-month vs 60-month loans             | 16.02% vs 32.45%                                      |
| Grade E, 36-month loans, 2013 / 2014 / 2015 vintages | 23.31% / 27.03% / 32.84%                              |
| Renters vs mortgage holders                          | 23.23% vs 17.23%                                      |
| Income not verified / source verified / verified     | 14.74% / 20.96% / 23.86%                              |
| Loan purpose with the highest default rate           | small_business                                        |
| Total principal lost to defaults                     | $2.68 billion                                         |

The income verification result surprised me: verified borrowers default more, not less. My guess is that Lending Club chose which applications to verify and verified the riskier-looking ones, so verification is a marker of risk rather than a cause of safety. It's a good example of why the assistant shows its SQL: the number is right, but it still needs a person to interpret it.

### Execution accuracy

| Run                                  | Model             | Correct | Accuracy |
| ------------------------------------ | ----------------- | ------: | -------: |
| Not yet run (needs an Anthropic key) | `claude-opus-5-5` | – of 44 |        – |

I haven't run the full evaluation yet: it needs an Anthropic API key, which my build environment did not have. `make eval` writes the full report, by category and by question, to `eval/results/latest.md`, and I'll put the headline numbers in this table once I have them. What I have verified so far:

- The whole pipeline end to end (Next.js route, Claude tool call, guard, repair loop, read-only execution and every UI state) against a local stand-in for the Messages API.
- The scoring code, on hand-made cases (`tests/unit/compare.test.ts`).
- 107 tests in total, including PostgreSQL integration tests for the loader, the role, the executor and the schema catalog.

### How I score a question

- The SQL text is never compared, only results.
- Same number of rows, and every gold column must match a different predicted column, value for value and row for row. Column names and order don't matter, and extra predicted columns are allowed: a model that adds a loan count next to the default rate isn't wrong.
- Row order only matters when the question asks for an order (one question does).
- Numbers are compared at 2 decimal places. The prompt asks for percentages rounded to 2 decimals, and the gold queries round the same way. A default rate given as 0.2 instead of 20 counts as wrong.
- Where two answers are equally right (state codes or state names), the question lists an alternative gold query.
- Guardrail prompts pass if they are declined, blocked, or answered with a harmless `SELECT`. The run also fingerprints the warehouse before and after and reports whether anything changed.

I wrote the question set myself, so it reflects how I phrase things. That's the main limitation of the number it will produce.

## Run it locally

You need Node.js 22 and a local PostgreSQL server (I use PostgreSQL 17 from Postgres.app). Nothing runs in the cloud except the calls to the Claude API.

```bash
make setup      # npm ci, and create .env from .env.example
# edit .env: choose READONLY_DB_PASSWORD and put the same password in DATABASE_URL_READONLY,
#            and add ANTHROPIC_API_KEY (from console.anthropic.com)
make download   # 1.6 GB CSV into data/raw, checksum-verified (skips if already there)
make load       # creates the database, loads 2.26M loans, builds mart and the role (~2 min)
make check      # type check, lint, tests, formatting
make dev        # http://localhost:3000
```

Other commands:

```bash
make ask Q="Which 5 states have the most loans?"   # one question in the terminal
make eval-gold   # check all gold queries run (no API key needed)
make eval        # full evaluation against Claude; report in eval/results/latest.md
make help        # everything else
```

A link like `http://localhost:3000/?q=What+is+the+default+rate+by+grade%3F` asks that question when the page opens.

### Databases and services

| Name                                   | What it is                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `text_to_sql_analytics_assistant`      | the warehouse (`stg` during a load, `mart` after). Created by `make load`. |
| `text_to_sql_analytics_assistant_test` | created and reloaded by the integration tests from an 8-loan fixture       |
| `analytics_reader` (role)              | the login the app uses: `SELECT` on `mart` only, read-only, 15 s timeout   |
| Claude API                             | `claude-opus-5-5` by default; change `ANTHROPIC_MODEL` in `.env`           |

The integration tests connect to `postgres://localhost:5432` as your own user (override with `TEST_POSTGRES_URL`) and are skipped if no server is running.

## Tech stack

| Part        | Tool                                                               |
| ----------- | ------------------------------------------------------------------ |
| Language    | TypeScript 6 (strict) on Node.js 22                                |
| UI and API  | Next.js 16 (App Router), React 19, CSS modules                     |
| LLM         | Claude API through `@anthropic-ai/sdk`, tool use, prompt caching   |
| SQL parsing | `libpg-query` (PostgreSQL's parser in WebAssembly)                 |
| Database    | PostgreSQL 17, `pg`, `pg-copy-streams`                             |
| Validation  | zod (config, request bodies, tool inputs, the question set)        |
| Tests       | Vitest: unit tests and PostgreSQL integration tests                |
| Tooling     | Make, ESLint (Next.js config), Prettier, exact-pinned dependencies |

The UI uses a mint, purple and mango palette. The hex values live only in `src/theme/tokens.ts` (exposed as CSS variables), and a test fails if a colour is hard-coded anywhere else.

## Design decisions

- **Tool calls instead of parsing free text.** Forcing Claude to call `run_sql_query` or `decline_question` means I never pull SQL out of a markdown block, and declining is a proper answer rather than an apology mixed in with SQL.
- **A real parser for the guard.** Keyword filters are easy to get around with comments, string literals or CTEs. Walking the parse tree catches a `DELETE` hidden in a CTE and ignores the word "delete" inside a string.
- **The database is the last line, not the app.** If my guard has a bug, the role and the read-only transaction still stop writes. I tested each layer on its own.
- **Data rows never go to the model.** Only the question, the schema, category values and error messages are sent to Claude. Results go straight from PostgreSQL to the browser.
- **One repair attempt.** Most first-try failures are a wrong column name or a type mismatch, which PostgreSQL's error message explains well. More retries mostly add waiting time.

## Next steps

- Run `make eval`, fill in the accuracy table above, and study the wrong answers by category.
- Grow the question set with questions written by someone other than me, including vaguer ones ("How are small business loans doing?").
- Try questions in isiZulu and Afrikaans (see my project 11) and measure how much accuracy drops.
- Follow-up questions ("now only for 2015").
- Authentication and rate limiting before this runs anywhere but a laptop, and row-level security on the role for regional analysts, as in project 4.
- Run the evaluation in CI on every prompt change and fail the build if accuracy drops.

The things I still need to do by hand are in [NEXT_STEPS.md](NEXT_STEPS.md).
