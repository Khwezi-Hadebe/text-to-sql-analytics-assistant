/** `make ask Q="..."`: ask one question from the terminal and print the SQL and result. */
import "dotenv/config";

import { closeServices, getAssistant } from "../src/lib/services";

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(" ").trim();
  if (!question) throw new Error('Usage: make ask Q="What is the default rate by grade?"');

  const assistant = await getAssistant();
  const answer = await assistant.ask(question);

  if (answer.status === "declined") {
    console.log(`Declined: ${answer.reason}`);
  } else if (answer.status === "failed") {
    console.log(`Failed: ${answer.error}`);
  } else {
    console.log(`${answer.sql}\n\n${answer.explanation}\n`);
    const { columns, rows, truncated } = answer.result;
    console.table(
      rows.map((row) => Object.fromEntries(columns.map((column, i) => [column.name, row[i]]))),
    );
    if (truncated) console.log(`(first ${rows.length} rows only)`);
  }
  const { inputTokens, outputTokens, cacheReadTokens } = answer.usage;
  console.log(
    `\nmodel ${assistant.model} · ${answer.attempts.length} attempt(s) · tokens in ${inputTokens}, out ${outputTokens}, cache read ${cacheReadTokens}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeServices);
