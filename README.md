# Text-to-SQL Analytics Assistant

I'm building an assistant that answers business questions about a loan portfolio in plain English. Claude writes the SQL, the app checks it is a single read-only query, and PostgreSQL runs it as a role that can only read the reporting tables. I also measure how often it gets the right answer on a labelled question set.

> Work in progress. This README grows with each milestone.

## Plan

1. Project skeleton, tooling and README outline (done)
2. Load the loan book (from my project 4) into a PostgreSQL star schema with a read-only role (this commit)
3. The assistant: schema-aware prompt, Claude call, SQL guardrails, safe execution
4. Next.js UI, API route and an execution-accuracy evaluation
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

## Run it locally (so far)

You need Node.js 22 and a local PostgreSQL server (I use PostgreSQL 17).

```bash
make setup      # npm ci, and create .env from .env.example
# edit .env: set READONLY_DB_PASSWORD and the same password in DATABASE_URL_READONLY
make download   # 1.6 GB CSV into data/raw, checksum-verified
make load       # create the database, load 2.26M loans, build mart (about 2 minutes)
make check      # type check, lint, tests, formatting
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
