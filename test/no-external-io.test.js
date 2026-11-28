const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");

const pool = require("../src/db");

test("la suite corre sin credenciales de integraciones reales", () => {
  for (const name of ["EMAIL_PASSWORD", "GOOGLE_REFRESH_TOKEN", "MP_ACCESS_TOKEN", "OPENAI_API_KEY"]) {
    assert.ok(!process.env[name], `${name} no debe tener valor en los tests`);
  }
  assert.equal(process.env.NODE_ENV, "test");
});

test("un test que olvida mockear la base falla en vez de conectarse a una real", async () => {
  await assert.rejects(async () => pool.query("SELECT 1"), /nunca base, correo ni APIs reales/);
});

test("no se pueden abrir conexiones de red ni usar fetch", async () => {
  assert.throws(() => net.connect({ port: 5432, host: "localhost" }), /la red/);
  assert.throws(() => fetch("https://example.com"), /fetch/);
});
