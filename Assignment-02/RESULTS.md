# DevLens baseline

| Ollama model | Correct category | Valid JSON + schema | Mean latency | API cost |
|---|---:|---:|---:|---:|
| llama3:latest | 6/6 (100%) | 6/6 (100%) | 30739 ms | $0 |
| gemma:2b | 4/6 (67%) | 6/6 (100%) | 10728 ms | $0 |

Six fixed [HTTP cases](DevLens/tasks.mjs) per model, sequentially, temperature 0. Success counts exact category matches. Validity counts final replies passing both JSON parsing and schema checks. Failures count against both rates. Wall time includes model loading and any validation retry. Local inference has no API fees. Electricity and hardware are excluded. See [individual replies and timings](runs.json).

Gemma labeled both HTTP 200 cases as rate limits. Llama distinguished the 3,100 ms response from the 85 ms response. All 12 replies passed validation on the first attempt. Category accuracy does not measure the quality of suggested actions.

This CPU run used Ollama 0.12.1 with model IDs `365c0bd3c000` and `b50d6c999e59`, respectively. A browser demo ran concurrently during part of the Llama test, so these timings reflect local load and should not be treated as an isolated speed comparison.
