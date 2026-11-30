const test = require("node:test");
const assert = require("node:assert/strict");

const { runSmokeTests, formatResults, exitCodeFor } = require("../scripts/smoke");

const API = "https://api.example.test";
const FRONTEND = "https://web.example.test";

// API simulada: todo en orden salvo lo que cada test sobrescribe.
const fakeFetch = (overrides = {}) => async (url, options = {}) => {
  const path = url.replace(API, "");
  const origin = options.headers?.Origin;
  const key = `${options.method || "GET"} ${path}`;
  if (overrides[key]) return overrides[key](options);
  if (url === FRONTEND) return new Response("<html></html>", { status: 200 });
  if (path === "/health") {
    const headers = origin === FRONTEND ? { "access-control-allow-origin": FRONTEND } : {};
    return Response.json({ status: "ok", database: "ok" }, { headers });
  }
  if (key === "POST /auth/login") {
    const body = JSON.parse(options.body);
    return body.password === "clave-demo" ? Response.json({ token: "t0k3n-secreto" }) : Response.json({ error: "x" }, { status: 401 });
  }
  if (path === "/plans" || path === "/classes") {
    return options.headers?.Authorization === "Bearer t0k3n-secreto"
      ? Response.json([{ id: 1 }, { id: 2 }])
      : Response.json({ error: "No autorizado" }, { status: 401 });
  }
  return Response.json({}, { status: 404 });
};

const run = (overrides, extra = {}) => runSmokeTests({
  apiUrl: `${API}/`, frontendUrl: FRONTEND, username: "demo", password: "clave-demo",
  fetchImpl: fakeFetch(overrides), timeoutMs: 500, ...extra,
});
const byName = (results, text) => results.find((r) => r.name.includes(text));

test("con todo en orden todas las verificaciones pasan y el código de salida es 0", async () => {
  const results = await run();
  assert.deepEqual(results.map((r) => r.status), Array(results.length).fill("ok"));
  assert.equal(byName(results, "planes y clases").detail, "/plans: 2, /classes: 2");
  assert.equal(exitCodeFor(results), 0);
});

test("informa con claridad cuándo la base de datos no está disponible", async () => {
  const results = await run({ "GET /health": () => Response.json({ status: "error", database: "error" }, { status: 503 }) });
  const health = byName(results, "/health");
  assert.equal(health.status, "fail");
  assert.match(health.detail, /\/health respondió 503/);
  assert.equal(exitCodeFor(results), 1);
});

test("detecta CORS mal configurado: origen propio rechazado u origen ajeno permitido", async () => {
  const sinCors = await run({ "GET /health": () => Response.json({ status: "ok", database: "ok" }) });
  assert.match(byName(sinCors, "acepta el origen").detail, /CORS_ORIGINS/);

  const abierto = await run({ "GET /health": () => Response.json({ status: "ok", database: "ok" }, { headers: { "access-control-allow-origin": "*" } }) });
  assert.equal(byName(abierto, "rechaza orígenes ajenos").status, "fail");
});

test("un login con credenciales incorrectas falla sin exponerlas y omite la lectura", async () => {
  const results = await run({}, { password: "otra-clave" });
  const login = results.find((r) => r.name.startsWith("Login"));
  assert.equal(login.status, "fail");
  assert.match(login.detail, /login respondió 401/);
  assert.equal(byName(results, "planes y clases").status, "skip");
  const output = formatResults(results);
  assert.doesNotMatch(output, /otra-clave|clave-demo|t0k3n-secreto/);
});

test("el token y la contraseña nunca aparecen en la salida", async () => {
  const output = formatResults(await run());
  assert.doesNotMatch(output, /clave-demo|t0k3n-secreto/);
});

test("sin credenciales omite login y lectura; solo es exitoso si se pidió omitirlo", async () => {
  const results = await run({}, { username: undefined, password: undefined });
  assert.equal(byName(results, "Login").status, "skip");
  assert.equal(exitCodeFor(results), 1);
  assert.equal(exitCodeFor(results, { allowSkipLogin: true }), 0);
});

test("un servidor que no responde se informa como timeout, no como cuelgue", async () => {
  const results = await run({ "GET /health": (options) => new Promise((_, reject) => options.signal.addEventListener("abort", () => reject(Object.assign(new Error("abort"), { name: "AbortError" })))) });
  assert.match(byName(results, "/health").detail, /timeout/);
});

test("las rutas protegidas que responden 200 sin token se marcan como fallo", async () => {
  const results = await run({ "GET /plans": () => Response.json([]) });
  const guard = byName(results, "protegidas");
  assert.equal(guard.status, "fail");
  assert.match(guard.detail, /\/plans sin token respondió 200/);
});
