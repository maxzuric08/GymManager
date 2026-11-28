const test = require("node:test");
const assert = require("node:assert/strict");

const {
  EMAIL_ERROR_CODES,
  sendMembershipExpirationEmail,
  transporter,
} = require("../src/services/emailService");

test("un fallo SMTP no registra ni devuelve el detalle del proveedor", async () => {
  const originalUser = process.env.EMAIL_USER;
  const originalPassword = process.env.EMAIL_PASSWORD;
  const originalSendMail = transporter.sendMail;
  const originalConsoleError = console.error;
  const logged = [];

  process.env.EMAIL_USER = "sender@example.test";
  process.env.EMAIL_PASSWORD = "app-password";
  transporter.sendMail = async () => {
    throw new Error("provider-detail-should-not-leak");
  };
  console.error = (...args) => logged.push(args.join(" "));

  try {
    const result = await sendMembershipExpirationEmail(
      "member@example.test",
      "Ana",
      "Mensual",
      "2026-12-01"
    );

    assert.deepEqual(result, { success: false, error: EMAIL_ERROR_CODES.SEND_FAILED });
    assert.deepEqual(logged, ["[email] membership-expiration failed: SMTP_SEND_FAILED"]);
    assert.doesNotMatch(logged.join(" "), /provider-detail-should-not-leak/);
  } finally {
    if (originalUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = originalUser;
    if (originalPassword === undefined) delete process.env.EMAIL_PASSWORD;
    else process.env.EMAIL_PASSWORD = originalPassword;
    transporter.sendMail = originalSendMail;
    console.error = originalConsoleError;
  }
});

test("sin credenciales SMTP el recordatorio falla de forma segura", async () => {
  const originalUser = process.env.EMAIL_USER;
  const originalPassword = process.env.EMAIL_PASSWORD;
  const originalConsoleError = console.error;

  delete process.env.EMAIL_USER;
  delete process.env.EMAIL_PASSWORD;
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
    if (originalUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = originalUser;
    if (originalPassword === undefined) delete process.env.EMAIL_PASSWORD;
    else process.env.EMAIL_PASSWORD = originalPassword;
    console.error = originalConsoleError;
  }
});
