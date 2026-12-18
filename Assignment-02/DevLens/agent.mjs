import { models, analyze } from "./ai.mjs";
import { tasks } from "./tasks.mjs";
const root = document.querySelector("#agent");
root.innerHTML = `<div class="eyebrow">HTTP DIAGNOSTICS</div><h2>Analyze a request</h2>
<p>Only the HTTP status and duration go to the selected model.</p>
<div class="fields"><label>Request<select id="sample"></select></label>
<label>Model<select id="model"></select></label>
<label id="credentials">Gemini API key<input type="password" autocomplete="off" placeholder="Kept in this panel only"></label>
<button id="run">Analyze request →</button></div>
<p id="source"></p><article><div id="phase" role="status">Ready</div><pre id="answer">Choose a request to start.</pre></article>
<details><summary>Validation rules</summary><p>Exactly three nonempty strings. Category must be authentication, rate_limit, server_error, not_found, slow or healthy. One correction is allowed.</p></details>`;
const get = (id) => root.querySelector("#" + id);
const sample = get("sample"),
  model = get("model"),
  button = get("run"),
  output = get("answer"),
  phase = get("phase");
for (const m of models) model.add(new Option(m, m));
model.onchange = () => (get("credentials").hidden = model.value !== models[0]);
let requests = new Map();
let pinned;
function describe() {
  const entry = requests.get(sample.value);
  get("source").textContent = entry?.url
    ? entry.method + " " + entry.url
    : "Sample request";
}
function clearAnswer() {
  phase.className = "";
  phase.textContent = "Ready";
  output.textContent = "Choose a request to start.";
}
function refresh(target = sample.value) {
  const live = globalThis.liveMetrics?.() || [];
  if (pinned && !live.some((x) => x.id === pinned.id)) live.unshift(pinned);
  requests = new Map();
  sample.replaceChildren();
  for (const [i, x] of [...live, ...tasks].entries()) {
    const id = x.id || "sample-" + (i - live.length);
    const label = x.id
      ? "Live · " + x.method + " " + new URL(x.url).pathname
      : "Sample " + (i - live.length + 1);
    requests.set(id, x);
    sample.add(
      new Option(
        label + " · HTTP " + x.status + " · " + x.duration + " ms",
        id,
      ),
    );
  }
  if (requests.has(target)) sample.value = target;
  else if (target) clearAnswer();
  describe();
}
refresh();
sample.onchange = () => {
  pinned = requests.get(sample.value)?.id ? requests.get(sample.value) : null;
  describe();
  clearAnswer();
};
model.addEventListener("change", clearAnswer);
globalThis.selectRequest = (entry) => {
  pinned = entry;
  refresh(entry.id);
  clearAnswer();
};
globalThis.clearRequest = () => {
  pinned = null;
  refresh();
  clearAnswer();
};
globalThis.refreshMetrics = () => {
  if (!button.disabled && document.activeElement !== sample) refresh();
};
button.onclick = async () => {
  const { status, duration } = requests.get(sample.value);
  const start = performance.now();
  for (const n of [button, sample, model]) n.disabled = true;
  const clear = document.getElementById("clear");
  if (clear) clear.disabled = true;
  phase.className = "";
  phase.textContent = "Connecting…";
  output.textContent = "";
  let warning = "";
  try {
    const result = await analyze({
      request: { status, duration },
      model: model.value,
      key: get("credentials").querySelector("input").value.trim(),
      onText: (text) => {
        phase.textContent = warning + "Streaming JSON…";
        output.textContent = text;
      },
      onRetry: (error) => {
        warning = "Retry · " + error + " · ";
        phase.textContent = warning + "Requesting correction…";
        output.textContent = "";
      },
    });
    output.textContent = JSON.stringify(result.value, null, 2);
    phase.className = "good";
    phase.textContent =
      "✓ Schema valid · " +
      result.attempt +
      " of 2 attempts · " +
      ((performance.now() - start) / 1000).toFixed(2) +
      " s";
  } catch (e) {
    phase.className = "bad";
    phase.textContent = "Analysis failed";
    output.textContent = e.message;
  } finally {
    for (const n of [button, sample, model]) n.disabled = false;
    if (clear) clear.disabled = false;
    const action = document.querySelector("#controls .primary");
    if (action) action.disabled = false;
  }
};
