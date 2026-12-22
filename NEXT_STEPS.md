# Next steps (to do by hand)

Everything below needs either an account, a key, or a person looking at a screen.

## 1. Get a Claude API key

1. Sign in at https://console.anthropic.com, add billing, and create an API key.
2. Put it in `.env` as `ANTHROPIC_API_KEY=...` (never commit `.env`; it is git-ignored).
3. Optional: set `ANTHROPIC_MODEL` if you want to compare models. The default is `claude-opus-5-5`.

## 2. Set up the database on a fresh machine

```bash
make setup      # creates .env from .env.example
# in .env: pick READONLY_DB_PASSWORD and use the same password in DATABASE_URL_READONLY
make download   # 1.6 GB from Hugging Face, checksum-verified
make load       # about 2 minutes
make check
```

On this laptop the database `text_to_sql_analytics_assistant` is already loaded, and `.env` exists with a generated read-only password but no API key.

## 3. Run the evaluation and publish the result

```bash
make eval
```

- It asks Claude 52 questions (44 scored plus 8 guardrail prompts). Each question is one or two API calls with a cached schema prompt, so the cost should be small, but check the usage page in the console afterwards.
- Read `eval/results/latest.md`. Commit it (it is small); `eval/runs/*.json` is git-ignored.
- Fill in the "Execution accuracy" table in `README.md` with the real numbers, and write two or three sentences about the wrong answers: which categories, and why (wrong definition, wrong join, formatting such as fractions instead of percentages).
- Check the guardrail line says "Warehouse unchanged after the run: yes".
- If a gold answer looks debatable when you read the failures, it is fine to add an `alternativeGoldSql` to that question, but say so in the README.

## 4. Try the app and capture screenshots

```bash
make dev
```

Follow `docs/screenshots/README.md` for the list of screenshots and links, then add `answer.png` to the top of the README.

## 5. Things I could not verify in this session

- **Real Claude responses.** No API key was available, so the model was never called. The full pipeline (API route, tool calls, guard, repair loop, read-only execution, UI states) was tested against a local stand-in for the Messages API, and the request shape is unit-tested, but the first real run may surface surprises (for example, a model that adds a LIMIT, or rounds differently).
- **The default model id.** `claude-opus-5-5` is set as the default. If the API rejects it, change `ANTHROPIC_MODEL` in `.env` to a model your account can use.
- **Screenshots.** None are committed; `docs/screenshots/` holds the list.
- **A small-phone layout below 500 px wide.** Headless Chrome could not render narrower than about 500 px, so check the mobile view in a real browser's device mode.
- **Google Fonts at build time.** `next build` downloads Inter and Space Grotesk; it needs internet access the first time.

## 6. Before pushing

Push the five commits one at a time, as planned. Nothing in the repo contains a secret: `.env` and `data/raw/` are git-ignored.
