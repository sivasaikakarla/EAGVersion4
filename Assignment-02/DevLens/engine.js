(function (g) {
  const sensitive =
    /authorization|cookie|password|passwd|secret|token|api[-_]?key|session[-_]?id|email|phone/i;
  function redact(v, k = "") {
    if (sensitive.test(k)) return "[REDACTED]";
    if (Array.isArray(v)) return v.map((x) => redact(x));
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([a, b]) => [a, redact(b, a)]),
      );
    if (typeof v === "string")
      return v
        .replace(/Bearer\s+[^\s"']+/gi, "Bearer [REDACTED]")
        .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[EMAIL]")
        .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[JWT]");
    return v;
  }
  function urlSafe(s) {
    try {
      let u = new URL(s);
      u.username = "";
      u.password = "";
      u.hash = "";
      for (const k of [...u.searchParams.keys()])
        u.searchParams.set(k, "[REDACTED]");
      return redact(u.href);
    } catch {
      return "[invalid URL]";
    }
  }
  function headers(h = []) {
    return Object.fromEntries(h.map((x) => [x.name, redact(x.value, x.name)]));
  }
  function normalize(r) {
    return {
      id: crypto.randomUUID(),
      type: "network",
      timestamp: Date.parse(r.startedDateTime) || Date.now(),
      method: r.request.method,
      url: urlSafe(r.request.url),
      status: r.response.status,
      duration: Math.round(r.time),
      size: r.response.bodySize,
      requestHeaders: headers(r.request.headers),
      responseHeaders: headers(r.response.headers),
      mime: r.response.content?.mimeType || "",
      timings: r.timings,
    };
  }
  function endpoint(e) {
    let u = new URL(e.url);
    return (
      e.method +
      " " +
      u.origin +
      u.pathname.replace(
        /\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27,})(?=\/|$)/gi,
        "/{id}",
      )
    );
  }
  function insights(events) {
    let out = [];
    const net = events.filter((e) => e.type === "network");
    for (const e of net) {
      if (e.status >= 400 || e.status === 0) {
        let nearby = events.filter(
          (x) =>
            x.type === "console" &&
            Math.abs(x.timestamp - (e.timestamp + e.duration)) < 2000,
        );
        out.push({
          title: `HTTP ${e.status}: ${e.method} ${e.url}`,
          detail:
            e.status === 401
              ? "Check authentication configuration."
              : e.status === 429
                ? "Check rate limits and retry policy."
                : e.status >= 500
                  ? "Inspect backend logs and trace IDs."
                  : "Inspect request and browser connectivity.",
          evidence: [e.id, ...nearby.map((x) => x.id)],
          note: nearby.length
            ? "Nearby console errors may be related; timing is not proof."
            : "",
        });
      }
      if (e.duration > 1500)
        out.push({
          title: "Slow request",
          detail: `${e.duration} ms — ${e.url}`,
          evidence: [e.id],
        });
      if (e.size > 1000000)
        out.push({
          title: "Large response",
          detail: `${e.size} bytes — ${e.url}`,
          evidence: [e.id],
        });
    }
    for (let i = 1; i < net.length; i++) {
      let a = net[i];
      let b = net
        .slice(0, i)
        .reverse()
        .find(
          (x) =>
            x.method === a.method &&
            x.url === a.url &&
            a.timestamp - x.timestamp >= 0 &&
            a.timestamp - x.timestamp < 1000,
        );
      if (b)
        out.push({
          title: "Possible duplicate request",
          detail: a.url,
          evidence: [a.id, b.id],
        });
    }
    return out;
  }
  function discover(events) {
    let m = {};
    for (const e of events.filter((x) => x.type === "network")) {
      let k = endpoint(e);
      let a = (m[k] ??= { count: 0, statuses: [], total: 0 });
      a.count++;
      a.total += e.duration;
      if (!a.statuses.includes(e.status)) a.statuses.push(e.status);
    }
    return m;
  }
  function compare(a, b) {
    let x = discover(a),
      y = discover(b);
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].map((k) => ({
      endpoint: k,
      before: x[k] || null,
      after: y[k] || null,
    }));
  }
  function openapi(events) {
    let paths = {};
    for (const [k, v] of Object.entries(discover(events))) {
      let [method, url] = k.split(" "),
        u = new URL(url),
        p = u.pathname.replace(/%7Bid%7D/gi, "{id}");
      let op = {
        responses: Object.fromEntries(
          v.statuses
            .filter((s) => s >= 100 && s <= 599)
            .map((s) => [String(s), { description: "Observed response" }]),
        ),
      };
      if (!Object.keys(op.responses).length)
        op.responses.default = { description: "No HTTP response observed" };
      if (p.includes("{id}"))
        op.parameters = [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ];
      (paths[p] ??= {})[method.toLowerCase()] = op;
    }
    return {
      openapi: "3.0.3",
      info: { title: "Observed API", version: "1.0.0" },
      paths,
    };
  }
  g.Engine = { redact, normalize, insights, discover, compare, openapi };
})(globalThis);
