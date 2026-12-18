export const models = ["gemini-3.5-flash", "llama3:latest", "gemma:2b"];
export const schema = {
  type: "object",
  additionalProperties: false,
  required: ["category", "diagnosis", "nextStep"],
  properties: {
    category: {
      type: "string",
      enum: [
        "authentication",
        "rate_limit",
        "server_error",
        "not_found",
        "slow",
        "healthy",
      ],
    },
    diagnosis: { type: "string", minLength: 1 },
    nextStep: { type: "string", minLength: 1 },
  },
};
export function validate(raw) {
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected a JSON object");
  for (const k of schema.required) {
    if (typeof value[k] !== "string" || !value[k].trim())
      throw Error(k + " must be a nonempty string");
  }
  if (!schema.properties.category.enum.includes(value.category))
    throw Error("Unknown category: " + value.category);
  for (const k of Object.keys(value))
    if (!schema.required.includes(k)) throw Error("Unexpected field: " + k);
  return value;
}
export async function stream({ model, key, prompt, signal }, emit) {
  if (!models.includes(model)) throw Error("Unknown model");
  const google = model === models[0];
  if (google && !key) throw Error("Enter a Gemini API key");
  const url = google
    ? "https://generativelanguage.googleapis.com/v1beta/models/" +
      model +
      ":streamGenerateContent?alt=sse"
    : globalThis.chrome?.runtime?.id
      ? "http://127.0.0.1:11435/api/generate"
      : "http://127.0.0.1:11434/api/generate";
  const body = google
    ? {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          // Gemini uses a subset of JSON Schema. Enforce nonempty strings locally.
          responseJsonSchema: {
            ...schema,
            properties: {
              category: schema.properties.category,
              diagnosis: { type: "string" },
              nextStep: { type: "string" },
            },
          },
        },
      }
    : {
        model,
        prompt,
        format: schema,
        stream: true,
        options: { temperature: 0, num_predict: 220, num_ctx: 2048 },
      };
  const response = await fetch(url, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(google ? { "x-goog-api-key": key } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(
      "HTTP " +
        response.status +
        (google
          ? " — check Gemini key, model and quota"
          : " — check Ollama model and allowed origins"),
    );
  let buffer = "",
    done = false;
  function read(line) {
    if (!line.trim() || (google && !line.startsWith("data:"))) return;
    const event = JSON.parse(google ? line.slice(5) : line);
    if (event.error) throw Error("Model stream failed");
    const candidate = event.candidates?.[0];
    if (google) {
      for (const part of candidate?.content?.parts || [])
        if (part.text && !part.thought) emit(part.text);
      if (candidate?.finishReason) done = true;
    } else {
      if (event.response) emit(event.response);
      if (event.done) done = true;
    }
  }
  for await (const chunk of response.body.pipeThrough(
    new TextDecoderStream(),
  )) {
    const lines = (buffer + chunk).split("\n");
    buffer = lines.pop();
    lines.forEach(read);
  }
  read(buffer);
  if (!done) throw Error("Incomplete model stream");
}
export async function analyze(options, send = stream) {
  const { status, duration } = options.request;
  if (!Number.isFinite(status) || !Number.isFinite(duration))
    throw Error("Missing request metrics");
  let prompt =
    "Diagnose one HTTP request. HTTP status " +
    status +
    ", latency " +
    duration +
    " ms. For successful requests over 1500 ms use slow. Return JSON only. Give a brief evidence-based diagnosis and one concrete next step. Schema: " +
    JSON.stringify(schema);
  for (let attempt = 1; attempt <= 2; attempt++) {
    let raw = "";
    await send(
      {
        ...options,
        prompt,
        signal: options.signal || AbortSignal.timeout(90000),
      },
      (chunk) => {
        raw += chunk;
        options.onText?.(raw);
      },
    );
    try {
      return { value: validate(raw), attempt, raw };
    } catch (e) {
      if (attempt === 2) throw Error("Validation failed twice: " + e.message);
      options.onRetry?.(e.message);
      prompt +=
        "\nPrevious response: " +
        raw.slice(0, 1000) +
        "\nValidation error: " +
        e.message +
        "\nCorrect it and return only valid JSON.";
    }
  }
}
