const test = require("node:test");
const assert = require("node:assert/strict");

const {
  EMAIL_ERROR_CODES,
  buildRawEmail,
  createEmailSender,
  buildTrialConversionEmail,
  sendMembershipExpirationEmail,
} = require("../src/services/emailService");

const withGmailConfiguration = async (run) => {
  const original = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
    sender: process.env.GMAIL_SENDER,
  };

  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
  process.env.GOOGLE_REFRESH_TOKEN = "test-refresh-token";
  process.env.GMAIL_SENDER = "sender@example.test";

  try {
    await run();
  } finally {
    if (original.clientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = original.clientId;
    if (original.clientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = original.clientSecret;
    if (original.refreshToken === undefined) delete process.env.GOOGLE_REFRESH_TOKEN;
    else process.env.GOOGLE_REFRESH_TOKEN = original.refreshToken;
    if (original.sender === undefined) delete process.env.GMAIL_SENDER;
    else process.env.GMAIL_SENDER = original.sender;
  }
};

test("serializa un correo Gmail API con remitente, destinatario y HTML", () => {
  const raw = buildRawEmail({
    from: "sender@example.test",
    to: "member@example.test",
    subject: "Confirmación",
    html: "<strong>Funciona</strong>",
  });
  const decoded = Buffer.from(raw, "base64url").toString("utf8");

  assert.match(decoded, /From: sender@example\.test/);
  assert.match(decoded, /To: member@example\.test/);
  assert.match(decoded, new RegExp(
    `Subject: =\\?UTF-8\\?B\\?${Buffer.from("Confirmación", "utf8").toString("base64")}\\?=`
  ));
  assert.match(decoded, /Content-Type: text\/html/);
  assert.match(decoded, /<strong>Funciona<\/strong>/);
});

test("el correo de conversión usa APP_URL sin una URL hardcodeada", () => {
  const originalAppUrl = process.env.APP_URL;
  process.env.APP_URL = "https://gym.example.test";
  try {
    const email = buildTrialConversionEmail({
      userEmail: "member@example.test", userName: "Ana", expirationDate: "2026-11-15T12:15:00.000Z",
    });
    assert.match(email.html, /https:\/\/gym\.example\.test\//);
    assert.doesNotMatch(email.html, /localhost/);
    assert.match(email.html, /¿Te gustó la experiencia/);
  } finally {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  }
});

test("un fallo de Gmail API no registra ni devuelve su detalle", async () => {
  const originalConsoleError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(" "));
  const sendEmail = createEmailSender({
    createClient: () => ({
      users: {
        messages: {
          send: async () => { throw new Error("provider-detail-should-not-leak"); },
        },
      },
    }),
  });

  try {
    await withGmailConfiguration(async () => {
      const result = await sendEmail({ to: "member@example.test" }, "membership-expiration");
      assert.deepEqual(result, { success: false, error: EMAIL_ERROR_CODES.SEND_FAILED });
    });
    assert.deepEqual(logged, ["[email] membership-expiration failed: EMAIL_PROVIDER_SEND_FAILED"]);
    assert.doesNotMatch(logged.join(" "), /provider-detail-should-not-leak/);
  } finally {
    console.error = originalConsoleError;
  }
});

test("sin configuración Gmail el recordatorio falla de forma segura", async () => {
  const originalKey = process.env.GOOGLE_REFRESH_TOKEN;
  const originalConsoleError = console.error;
  delete process.env.GOOGLE_REFRESH_TOKEN;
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
    if (originalKey === undefined) delete process.env.GOOGLE_REFRESH_TOKEN;
    else process.env.GOOGLE_REFRESH_TOKEN = originalKey;
    console.error = originalConsoleError;
  }
});
