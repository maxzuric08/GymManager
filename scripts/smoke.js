#!/usr/bin/env node
// Smoke test de solo lectura contra un despliegue público (Render).
//
//   SMOKE_API_URL=https://<api>.onrender.com \
//   SMOKE_FRONTEND_URL=https://<frontend>.onrender.com \
//   SMOKE_USERNAME=<usuario demo> SMOKE_PASSWORD=<clave demo> \
//   npm run smoke
//
// No crea ni modifica datos y no envía correos: solo hace GET y un login.
// Nunca imprime contraseñas ni tokens.

const DEFAULT_TIMEOUT_MS = 60_000; // el plan gratuito de Render tarda en "despertar"
const FOREIGN_ORIGIN = "https://origen-ajeno.invalid";

const trimUrl = (value) => String(value || "").trim().replace(/\/+$/, "");

async function request(fetchImpl, url, { timeoutMs = DEFAULT_TIMEOUT_MS, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const describeError = (error) => (error?.name === "AbortError" ? "timeout" : error?.message || "error de red");

// Ejecuta las verificaciones y devuelve [{ name, status: "ok"|"fail"|"skip", detail }].
async function runSmokeTests({
  apiUrl,
  frontendUrl,
  username,
  password,
  role = "user",
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const api = trimUrl(apiUrl);
  const frontend = trimUrl(frontendUrl);
  const results = [];
  const record = (name, status, detail = "") => results.push({ name, status, detail });
  const check = async (name, fn) => {
    try {
      const detail = await fn();
      record(name, "ok", detail || "");
    } catch (error) {
      record(name, "fail", error.message || describeError(error));
    }
  };
  const call = async (path, options = {}) => {
    try {
      return await request(fetchImpl, `${api}${path}`, { timeoutMs, ...options });
    } catch (error) {
      throw new Error(`no se pudo conectar con ${path} (${describeError(error)})`);
    }
  };

  await check("Frontend publicado responde", async () => {
    let response;
    try {
      response = await request(fetchImpl, frontend, { timeoutMs });
    } catch (error) {
      throw new Error(`no se pudo conectar con el frontend (${describeError(error)})`);
    }
    if (response.status !== 200) throw new Error(`respondió ${response.status}, se esperaba 200`);
    return "200";
  });

  await check("API: /health y conexión a la base", async () => {
    const response = await call("/health");
    if (response.status !== 200) throw new Error(`/health respondió ${response.status}, se esperaba 200`);
    const body = await response.json().catch(() => ({}));
    if (body.database !== "ok") throw new Error(`la base de datos no está disponible (database=${body.database})`);
    return "status ok, database ok";
  });

  await check("CORS: acepta el origen del frontend", async () => {
    const response = await call("/health", { headers: { Origin: frontend } });
    const allowed = response.headers.get("access-control-allow-origin");
    if (allowed !== frontend) {
      throw new Error(`la API no permite el origen ${frontend} (access-control-allow-origin=${allowed || "ausente"}). Revisá CORS_ORIGINS`);
    }
    return "origen permitido";
  });

  await check("CORS: rechaza orígenes ajenos", async () => {
    const response = await call("/health", { headers: { Origin: FOREIGN_ORIGIN } });
    const allowed = response.headers.get("access-control-allow-origin");
    if (allowed) throw new Error(`la API permitió un origen ajeno (access-control-allow-origin=${allowed})`);
    return "origen ajeno bloqueado";
  });

  await check("Rutas protegidas exigen autenticación", async () => {
    for (const path of ["/plans", "/classes"]) {
      const response = await call(path);
      if (response.status !== 401) throw new Error(`${path} sin token respondió ${response.status}, se esperaba 401`);
    }
    return "/plans y /classes responden 401 sin token";
  });

  let token = null;
  if (!username || !password) {
    record("Login con usuario demo", "skip", "faltan SMOKE_USERNAME / SMOKE_PASSWORD");
    record("Lectura de planes y clases", "skip", "requiere login");
  } else {
    await check(`Login con usuario demo (rol ${role})`, async () => {
      const response = await call("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      if (response.status !== 200) throw new Error(`el login respondió ${response.status}; revisá usuario, clave y rol`);
      const body = await response.json().catch(() => ({}));
      if (!body.token) throw new Error("el login no devolvió token");
      token = body.token;
      return "sesión iniciada";
    });

    if (token) {
      await check("Lectura de planes y clases", async () => {
        const details = [];
        for (const path of ["/plans", "/classes"]) {
          const response = await call(path, { headers: { Authorization: `Bearer ${token}` } });
          if (response.status !== 200) throw new Error(`${path} respondió ${response.status}, se esperaba 200`);
          const body = await response.json().catch(() => null);
          if (!Array.isArray(body)) throw new Error(`${path} no devolvió una lista`);
          details.push(`${path}: ${body.length}`);
        }
        return details.join(", ");
      });
    } else {
      record("Lectura de planes y clases", "skip", "el login falló");
    }
  }

  return results;
}

function formatResults(results) {
  const icons = { ok: "✔", fail: "✖", skip: "–" };
  return results
    .map((r) => `${icons[r.status]} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`)
    .join("\n");
}

// Código de salida: 1 si algo falló, o si se omitió el login sin pedirlo explícitamente.
function exitCodeFor(results, { allowSkipLogin = false } = {}) {
  if (results.some((r) => r.status === "fail")) return 1;
  if (!allowSkipLogin && results.some((r) => r.status === "skip")) return 1;
  return 0;
}

async function main() {
  const apiUrl = process.env.SMOKE_API_URL;
  const frontendUrl = process.env.SMOKE_FRONTEND_URL;
  if (!apiUrl || !frontendUrl) {
    console.error("Faltan SMOKE_API_URL y/o SMOKE_FRONTEND_URL. Ver README, sección \"Smoke test de producción\".");
    process.exit(2);
  }

  console.log(`Smoke test\n  API:      ${trimUrl(apiUrl)}\n  Frontend: ${trimUrl(frontendUrl)}\n`);
  const results = await runSmokeTests({
    apiUrl,
    frontendUrl,
    username: process.env.SMOKE_USERNAME,
    password: process.env.SMOKE_PASSWORD,
    role: process.env.SMOKE_ROLE || "user",
  });

  console.log(formatResults(results));
  const code = exitCodeFor(results, { allowSkipLogin: process.env.SMOKE_SKIP_LOGIN === "1" });
  const failed = results.filter((r) => r.status === "fail").length;
  const reason = failed
    ? `${failed} verificación(es) con error`
    : "se omitió el login: definí SMOKE_USERNAME y SMOKE_PASSWORD (o SMOKE_SKIP_LOGIN=1 para omitirlo a propósito)";
  console.log(code === 0 ? "\nResultado: OK" : `\nResultado: FALLÓ (${reason})`);
  process.exit(code);
}

if (require.main === module) main();

module.exports = { runSmokeTests, formatResults, exitCodeFor };
