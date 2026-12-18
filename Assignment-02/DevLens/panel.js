const $ = (id) => document.getElementById(id);
let events = [],
  baseline = [],
  paused = false,
  tab = "Overview",
  selected = null,
  filter = "",
  storage = null;
const tabs = [
  "Overview",
  "Network",
  "Console",
  "Storage",
  "Performance",
  "API discovery",
  "Compare",
  "AI Agent",
];
function el(tag, text, parent) {
  let n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (parent) parent.append(n);
  return n;
}
function button(text, fn, parent = $("controls")) {
  let n = el("button", text, parent);
  n.onclick = fn;
  return n;
}
function pre(v, p = $("view")) {
  el("pre", typeof v === "string" ? v : JSON.stringify(v, null, 2), p);
}
function download(name, v) {
  let u = URL.createObjectURL(
    new Blob([JSON.stringify(v, null, 2)], { type: "application/json" }),
  );
  let a = el("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function add(e) {
  if (paused) return;
  events.push(e);
  if (events.length > 2000) events.shift();
  schedule();
}
let timer;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(render, 150);
}
chrome.devtools.network.onRequestFinished.addListener((r) =>
  add(Engine.normalize(r)),
);
// Instrument only the inspected page; no console arguments or storage values are collected.
const install = `(()=>{if(window.__devlensCapture)return;const q=[];Object.defineProperty(window,'__devlensCapture',{value:q,configurable:true});const push=(kind,message)=>{q.push({kind,message:String(message).slice(0,500),timestamp:Date.now()});if(q.length>200)q.shift()};window.addEventListener('error',e=>push('error',e.message));window.addEventListener('unhandledrejection',()=>push('error','Unhandled promise rejection'));for(const kind of ['error','warn']){const original=console[kind];console[kind]=function(...args){push(kind,typeof args[0]==='string'?args[0]:'Console '+kind);return original.apply(this,args)}}})()`;
function evaluate(code, cb = () => {}) {
  chrome.devtools.inspectedWindow.eval(code, (result, error) =>
    cb(error ? null : result),
  );
}
function init() {
  evaluate(install);
}
init();
chrome.devtools.network.onNavigated.addListener(init);
setInterval(() => {
  if (paused) return;
  evaluate("window.__devlensCapture?.splice(0,200) || []", (r) => {
    for (const x of r || [])
      add({ id: crypto.randomUUID(), type: "console", ...Engine.redact(x) });
  });
}, 1000);
function snapshot() {
  evaluate(`(async()=>{})`, () => {});
  evaluate(
    `(()=>{const keys=s=>Object.keys(s).map(k=>({key:k,length:(s.getItem(k)||'').length}));return {local:keys(localStorage),session:keys(sessionStorage),visibleCookieCount:document.cookie?document.cookie.split(';').length:0}})()`,
    (r) => {
      storage = Engine.redact(r);
      render();
    },
  );
}
globalThis.liveMetrics = () =>
  events
    .filter((e) => e.type === "network")
    .slice(-30)
    .reverse()
    .map(({ id, method, url, status, duration }) => ({
      id,
      method,
      url,
      status,
      duration,
    }));
function render() {
  $("agent").hidden = tab !== "AI Agent";
  if (tab === "AI Agent") globalThis.refreshMetrics?.();
  $("nav").replaceChildren();
  $("metrics").replaceChildren();
  $("controls").replaceChildren();
  $("view").replaceChildren();
  for (const t of tabs) {
    let b = button(
      t,
      () => {
        tab = t;
        selected = null;
        render();
      },
      $("nav"),
    );
    if (t === tab) b.className = "active";
  }
  let net = events.filter((e) => e.type === "network");
  for (const [k, v] of [
    ["Requests", net.length],
    ["Failures", net.filter((e) => e.status >= 400 || e.status === 0).length],
    [
      "Mean latency",
      Math.round(net.reduce((s, e) => s + e.duration, 0) / (net.length || 1)) +
        " ms",
    ],
    ["Console", events.length - net.length],
  ]) {
    let a = el("div", undefined, $("metrics"));
    a.className = "metric";
    el("span", k, a);
    el("b", v, a);
  }
  let view = $("view");
  button("Export session", () => download("devlens-session.json", events));
  if (tab === "Overview") {
    let issues = Engine.insights(events);
    el("h2", "Detected issues", view);
    el(
      "p",
      "Rule-based evidence analysis. No external AI service is contacted.",
      view,
    );
    for (const x of issues.slice(-100).reverse()) {
      let a = el("article", undefined, view);
      el("strong", x.title, a);
      el("p", x.detail + " " + (x.note || ""), a);
      el("small", "Evidence: " + x.evidence.join(", "), a);
    }
    if (!issues.length) el("p", "No issues detected yet.", view);
  } else if (tab === "Network") {
    let inp = el("input", undefined, $("controls"));
    inp.placeholder = "Filter URL or status";
    inp.value = filter;
    inp.onchange = () => {
      filter = inp.value;
      render();
    };
    let table = el("table", undefined, view);
    let tr = el("tr", undefined, table);
    for (const h of ["Method", "URL", "Status", "Time"]) el("th", h, tr);
    for (const e of net
      .filter((e) =>
        JSON.stringify([e.url, e.status, e.method]).includes(filter),
      )
      .slice(-300)
      .reverse()) {
      let r = el("tr", undefined, table);
      r.dataset.id = e.id;
      if (e.id === selected) r.className = "chosen";
      if (e.status >= 400 || e.status === 0) r.classList.add("bad");
      r.onclick = () => {
        selected = e.id;
        render();
      };
      for (const v of [e.method, e.url, e.status, e.duration + " ms"])
        el("td", v, r);
    }
    let e = net.find((x) => x.id === selected);
    if (e) {
      const analyzeButton = button("Analyze this request →", () => {
        tab = "AI Agent";
        render();
        globalThis.selectRequest(e);
      });
      analyzeButton.className = "primary";
      analyzeButton.disabled = $("run")?.disabled ?? true;
      el("h2", "Selected request", view);
      pre(e);
      button("Copy sanitized cURL", () =>
        navigator.clipboard.writeText(
          "curl -X " + e.method + " " + JSON.stringify(e.url),
        ),
      );
    }
  } else if (tab === "Console") {
    for (const e of events.filter((e) => e.type === "console").reverse())
      pre(new Date(e.timestamp).toISOString() + " " + e.kind + " " + e.message);
  } else if (tab === "Storage") {
    button("Refresh metadata", snapshot);
    pre(
      storage ||
        "Click refresh. Values are not collected; HttpOnly cookies are not visible.",
    );
  } else if (tab === "Performance") {
    button("Read page performance", () =>
      evaluate(
        `(()=>({navigation:performance.getEntriesByType('navigation').map(x=>({duration:x.duration,domComplete:x.domComplete})),resources:performance.getEntriesByType('resource').map(x=>({type:x.initiatorType,duration:x.duration,bytes:x.transferSize}))}))()`,
        (r) => {
          view.replaceChildren();
          pre(r, view);
        },
      ),
    );
    pre(
      net
        .slice()
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 20)
        .map((e) => ({ url: e.url, ms: e.duration })),
    );
  } else if (tab === "API discovery") {
    button("Export OpenAPI", () =>
      download("openapi.json", Engine.openapi(events)),
    );
    pre(Engine.discover(events));
  } else if (tab === "Compare") {
    button("Save current as baseline", () => {
      baseline = structuredClone(events);
      render();
    });
    el(
      "p",
      "Baseline: " +
        baseline.length +
        " events. Clear current session and reproduce the issue.",
      view,
    );
    pre(Engine.compare(baseline, events));
  }
}
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "Resume" : "Pause";
  $("status").textContent = paused ? "Paused" : "Recording";
  if (!paused) evaluate("window.__devlensCapture?.splice(0,200)");
};
$("clear").onclick = () => {
  events = [];
  globalThis.clearRequest?.();
  selected = null;
  render();
};
render();
