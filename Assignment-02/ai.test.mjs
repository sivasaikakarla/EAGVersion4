import test from "node:test";
import assert from "node:assert/strict";
import { analyze, models, validate, schema } from "./DevLens/ai.mjs";
const good = {
  category: "authentication",
  diagnosis: "HTTP 401",
  nextStep: "Check credentials",
};
const options = {
  model: models[0],
  key: "test-only",
  request: { status: 401, duration: 90, url: "PRIVATE" },
};
test("strict schema", () => {
  assert.deepEqual(validate(JSON.stringify(good)), good);
  for (const value of [
    null,
    [],
    {},
    { ...good, category: "bad" },
    { ...good, nextStep: " " },
    { ...good, diagnosis: 1 },
    { ...good, extra: true },
  ])
    assert.throws(() => validate(JSON.stringify(value)));
});
test("validation error goes into the single correction prompt", async () => {
  const prompts = [];
  const result = await analyze(options, ({ prompt }, emit) => {
    prompts.push(prompt);
    emit(prompts.length === 1 ? "{}" : JSON.stringify(good));
  });
  assert.equal(result.attempt, 2);
  assert.match(
    prompts[1],
    /Validation error: category must be a nonempty string/,
  );
});
test("invalid JSON stops after two attempts", async () => {
  let calls = 0;
  await assert.rejects(
    analyze(options, (_, emit) => {
      calls++;
      emit("{");
    }),
    /failed twice/,
  );
  assert.equal(calls, 2);
});
test("Gemini SSE streams split UTF-8 and validates the full reply", async (t) => {
  const chunks = [];
  const raw = JSON.stringify({ ...good, diagnosis: "HTTP 401 → auth" });
  const data = [raw.slice(0, 12), raw.slice(12)]
    .map(
      (text, i) =>
        "data: " +
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text }] },
              finishReason: i ? "STOP" : undefined,
            },
          ],
        }),
    )
    .join("\r\n\r\n");
  t.mock.method(globalThis, "fetch", async (url, req) => {
    assert.ok(url.endsWith(":streamGenerateContent?alt=sse"));
    assert.equal(req.headers["x-goog-api-key"], options.key);
    assert.ok(!req.body.includes("PRIVATE"));
    assert.deepEqual(
      JSON.parse(req.body).generationConfig.responseJsonSchema.required,
      schema.required,
    );
    return new Response(
      new ReadableStream({
        start(c) {
          for (const byte of new TextEncoder().encode(data))
            c.enqueue(Uint8Array.of(byte));
          c.close();
        },
      }),
    );
  });
  const result = await analyze({
    ...options,
    onText: (text) => chunks.push(text),
  });
  assert.deepEqual(chunks, [raw.slice(0, 12), raw]);
  assert.equal(result.raw, raw);
});
test("transport errors do not trigger validation retries", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("", { status: 429 }),
  );
  await assert.rejects(analyze(options), /HTTP 429/);
  assert.equal(mock.mock.callCount(), 1);
});
