// Se carga antes de cada archivo de test (node --import). Garantiza que la suite
// nunca toque datos ni servicios reales: sin red (PostgreSQL, SMTP/Gmail, OpenAI,
// Mercado Pago) y sin credenciales heredadas del entorno o de un .env local.
const net = require("node:net");

const SENSITIVE_ENV_VARS = [
  "DATABASE_URL", "DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME", "DB_PORT",
  "EMAIL_USER", "EMAIL_PASSWORD",
  "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GMAIL_SENDER",
  "MP_ACCESS_TOKEN", "MP_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
];

// Vacías (no borradas): dotenv no pisa variables ya definidas, así un .env local no se cuela.
for (const name of SENSITIVE_ENV_VARS) process.env[name] = "";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-only-secret";

const forbidden = (what) => {
  throw new Error(
    `Un test intentó usar ${what}. Las pruebas deben usar mocks: nunca base, correo ni APIs reales.`
  );
};

// Cualquier conexión TCP (pg, SMTP, HTTPS de Google/OpenAI/Mercado Pago) pasa por acá.
net.Socket.prototype.connect = function connect() {
  return forbidden("la red");
};
globalThis.fetch = () => forbidden("fetch");
