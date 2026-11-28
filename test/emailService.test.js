const test = require("node:test");
const assert = require("node:assert/strict");

const {
  EMAIL_ERROR_CODES,
  createEmailSender,
  sendMembershipExpirationEmail,
} = require("../src/services/emailService");

test("un fallo del proveedor no registra ni devuelve su detalle", async () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.EMAIL_FROM;
  const originalConsoleError = console.error;
  const logged = [];

  process.env.RESEND_API_KEY = "test-key";
  process.env.EMAIL_FROM = "GymManager <onboarding@resend.dev>";
  console.error = (...args) => logged.push(args.join(" "));
  const sendEmail = createEmailSender({
    createClient: () => ({
      emails: { send: async () => ({ error: { message: "provider-detail-should-not-leak" } }) },
    }),
  });

  try {
    const result = await sendEmail({ to: "member@example.test" }, "membership-expiration");

    assert.deepEqual(result, { success: false, error: EMAIL_ERROR_CODES.SEND_FAILED });
    assert.deepEqual(logged, ["[email] membership-expiration failed: EMAIL_PROVIDER_SEND_FAILED"]);
    assert.doesNotMatch(logged.join(" "), /provider-detail-should-not-leak/);
  } finally {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = originalFrom;
    console.error = originalConsoleError;
  }
});

test("sin configuración del proveedor el recordatorio falla de forma segura", async () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.EMAIL_FROM;
  const originalConsoleError = console.error;

  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  console.error = () => {};

  try {
    const result = await sendMembershipExpirationEmail(
      "member@example.test",
      "Ana",
      "Mensual",
      "2026-12-01"
    );
    assert.deepEqual(result, { success: false, error: EMAIL_ERROR_CODES.NOT_CONFIGURED });
  } finally {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = originalFrom;
    console.error = originalConsoleError;
  }
});
