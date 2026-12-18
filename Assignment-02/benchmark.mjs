import { analyze, models } from "./DevLens/ai.mjs";
import { tasks } from "./DevLens/tasks.mjs";
import { writeFile } from "node:fs/promises";
const rows = [];
for (const model of models.slice(1)) {
  for (const request of tasks) {
    const start = performance.now(),
      row = { model, request, errors: [] };
    try {
      const result = await analyze({
        model,
        request,
        onRetry: (error) => row.errors.push(error),
      });
      row.reply = result.value;
    } catch (e) {
      row.failure = e.message;
    }
    row.ms = Math.round(performance.now() - start);
    rows.push(row);
    console.log(
      model,
      request.status,
      row.reply?.category,
      row.ms,
      row.failure || "",
    );
    await writeFile("runs.json", JSON.stringify(rows, null, 2) + "\n");
  }
}
const lines = [
  "# DevLens baseline",
  "",
  "| Ollama model | Correct category | Valid JSON + schema | Mean latency | API cost |",
  "|---|---:|---:|---:|---:|",
];
for (const model of models.slice(1)) {
  const runs = rows.filter((r) => r.model === model);
  const rate = (n) =>
    n + "/" + runs.length + " (" + Math.round((n * 100) / runs.length) + "%)";
  lines.push(
    "| " +
      model +
      " | " +
      rate(
        runs.filter((r) => r.reply?.category === r.request.expected).length,
      ) +
      " | " +
      rate(runs.filter((r) => r.reply).length) +
      " | " +
      Math.round(runs.reduce((s, r) => s + r.ms, 0) / runs.length) +
      " ms | $0 |",
  );
}
lines.push(
  "",
  "Six fixed [HTTP cases](DevLens/tasks.mjs) per model, sequentially, temperature 0. Success counts exact category matches. Validity counts final replies passing both JSON parsing and schema checks. Failures count against both rates. Wall time includes model loading and any validation retry. Local inference has no API fees. Electricity and hardware are excluded. See [individual replies and timings](runs.json).",
  "",
);
await writeFile("RESULTS.md", lines.join("\n"));
