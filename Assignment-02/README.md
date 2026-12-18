# Session 2 · DevLens AI

[Watch the walkthrough](https://youtu.be/Q9LKBQoOfbw) · [Jump to request selection](https://youtu.be/Q9LKBQoOfbw?t=55) · [Benchmark table](RESULTS.md) · [Recorded responses](runs.json) · [Extension](DevLens/)

DevLens adds a streaming HTTP diagnosis to the original DevTools panel. It still collects network events locally and keeps the rule-based Overview. The AI Agent tab sends a request only when you click **Analyze request**.

## Analyze one failed request

Open **DevTools → DevLens** before reproducing the issue. In DevLens **Network**, type a status such as `404` or a URL fragment and press Enter. Click the matching row, check its method and URL, then click **Analyze this request →**. AI Agent keeps that request selected by its unique ID. Confirm the displayed path, choose a model and click **Analyze request**. The URL stays local. After making a fix, repeat the original action and verify the new status in Network.

## Try Gemini Flash

1. Open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose this assignment’s `DevLens` folder. Disable the first version if both panels appear.
2. Open DevTools on a test site, select **DevLens**, reload the page and open **AI Agent**. Select one of the latest 30 requests or a sample. For samples alone, open **Extension options** from the extension’s Details page.
3. Select `gemini-3.5-flash`, enter a [Gemini API key](https://aistudio.google.com/apikey) and click **Analyze request**. The extension keeps the key in the open panel, never in source or extension storage. Provider quotas and charges may apply.
4. Watch the JSON appear as it arrives. Wait for **Schema valid** before using the result. Check the diagnosis against the actual request.

The only captured data sent for analysis are the HTTP status and duration. The prompt also includes instructions and the schema. On a validation failure, DevLens sends the prior output (up to 1,000 characters) and validation error once to the same model. A second failure is displayed as an error. Transport errors do not trigger correction. The extension never executes model output.

## Use local models

Install Ollama and pull the models with `ollama pull llama3:latest` and `ollama pull gemma:2b`. From this directory run the following command, replacing EXTENSION_ID with the ID shown on Chrome’s extensions page.

```sh
bash serve-local.sh EXTENSION_ID
```

Keep the terminal open while testing. The script starts a separate loopback server on port 11435 and allows the specified Chrome extension origin. Set OLLAMA_MODELS to the directory containing your models if needed. Select the local model in the same dropdown. Stop the extra server with Ctrl+C.

## Reproduce the comparison

Run from Assignment-02 with Node 22 and the regular Ollama server on port 11434. No npm dependencies are needed.

```sh
node --test ai.test.mjs
node benchmark.mjs
```

The benchmark overwrites runs.json and RESULTS.md. It uses the same [streaming and validation code](DevLens/ai.mjs) as the extension. No baseline file shipped with Session 1, so the [six fixed cases](DevLens/tasks.mjs) cover authentication, throttling, server failure, a missing resource, a slow success and a healthy request. Expected labels stay out of the prompt.

The live comparison uses two local models. The Gemini adapter was tested with simulated, fragmented server-sent events. A live Gemini run requires a key.

For a live test page, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory DevLens`, visit http://127.0.0.1:8000/demo.html and click **Failed request** with DevLens open. Look for HTTP 404 in AI Agent.
