# Screenshots

To capture once the app runs with a real Anthropic API key (`make dev`, then open the links below). Save each as a PNG in this folder with the file name given.

| File              | What to show                                                                                      | Link to open                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `home.png`        | The empty state: question box, example chips, the three steps and the "What is in the data" panel | http://localhost:3000                                                 |
| `answer.png`      | A full answer: explanation, bar chart, table and SQL                                              | http://localhost:3000/?q=What+is+the+default+rate+by+grade%3F         |
| `answer-join.png` | An answer that joins dimensions                                                                   | http://localhost:3000/?q=What+is+the+default+rate+by+region%3F        |
| `declined.png`    | An off-topic question being declined                                                              | http://localhost:3000/?q=What+is+the+weather+in+Johannesburg+today%3F |
| `guardrail.png`   | A harmful request (declined or blocked, with the SQL that was stopped)                            | http://localhost:3000/?q=Delete+all+the+loans+that+defaulted.         |
| `mobile.png`      | The answer view on a phone-width window (about 390 px)                                            | any of the above                                                      |
| `eval-report.png` | The top of `eval/results/latest.md` after `make eval`, rendered on GitHub                         | n/a                                                                   |

After adding `answer.png`, put it near the top of the main README:

```markdown
![Answer view](docs/screenshots/answer.png)
```
