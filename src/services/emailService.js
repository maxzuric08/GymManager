const { google } = require("googleapis");

const EMAIL_ERROR_CODES = Object.freeze({
  NOT_CONFIGURED: "EMAIL_PROVIDER_NOT_CONFIGURED",
  SEND_FAILED: "EMAIL_PROVIDER_SEND_FAILED",
});

const isEmailConfigured = () => Boolean(
  process.env.GOOGLE_CLIENT_ID?.trim()
  && process.env.GOOGLE_CLIENT_SECRET?.trim()
  && process.env.GOOGLE_REFRESH_TOKEN?.trim()
  && process.env.GMAIL_SENDER?.trim()
);

const logEmailFailure = (operation, code) => {
  console.error(`[email] ${operation} failed: ${code}`);
};

const createGmailClient = () => {
  const oauthClient = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  oauthClient.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return google.gmail({ version: "v1", auth: oauthClient });
};

const encodeEmailHeader = (value) => {
  const headerValue = String(value ?? "");
  return /[^\x20-\x7E]/.test(headerValue)
    ? `=?UTF-8?B?${Buffer.from(headerValue, "utf8").toString("base64")}?=`
    : headerValue;
};

const buildRawEmail = ({ from, to, subject, html }) => Buffer.from([
  `From: ${from}`,
  `To: ${to}`,
  `Subject: ${encodeEmailHeader(subject)}`,
  "MIME-Version: 1.0",
  "Content-Type: text/html; charset=utf-8",
  "Content-Transfer-Encoding: 8bit",
  "",
  html,
].join("\r\n"), "utf8").toString("base64url");

const createEmailSender = ({ createClient = createGmailClient } = {}) =>
  async (mailOptions, operation) => {
    if (!isEmailConfigured()) {
      logEmailFailure(operation, EMAIL_ERROR_CODES.NOT_CONFIGURED);
      return { success: false, error: EMAIL_ERROR_CODES.NOT_CONFIGURED };
    }

    try {
      const gmail = createClient();
      await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw: buildRawEmail(mailOptions) },
      });
      return { success: true };
    } catch {
      logEmailFailure(operation, EMAIL_ERROR_CODES.SEND_FAILED);
      return { success: false, error: EMAIL_ERROR_CODES.SEND_FAILED };
    }
  };

const sendEmail = createEmailSender();

const getFrontendLoginUrl = () => {
  try {
    const url = new URL(process.env.APP_URL);
    if (!/^https?:$/.test(url.protocol)) return null;
    return new URL("/", url).toString();
  } catch {
    return null;
  }
};

const formatDateTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha no disponible";
  return date.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// Función para enviar email de vencimiento de membresía
const sendMembershipExpirationEmail = async (userEmail, userName, planName, expirationDate) => {
  const loginUrl = getFrontendLoginUrl();
  if (!loginUrl) {
    logEmailFailure("membership-expiration", EMAIL_ERROR_CODES.NOT_CONFIGURED);
    return { success: false, error: EMAIL_ERROR_CODES.NOT_CONFIGURED };
  }
  const mailOptions = {
    from: process.env.GMAIL_SENDER,
    to: userEmail,
    subject: '⏰ Tu membresía está próxima a vencer',
    html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
            <h1 style="margin: 0;">¡Atención!</h1>
            <p style="margin: 10px 0 0 0;">Tu membresía está por vencer</p>
          </div>

          <div style="background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px;">
            <p>Hola <strong>${escapeHtml(userName)}</strong>,</p>

            <p>Queremos avisarte que tu plan <strong>${escapeHtml(planName)}</strong> vencerá el <strong>${formatDateTime(expirationDate)}</strong>.</p>

            <p style="background: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; border-radius: 4px; color: #856404;">
              ⚠️ Una vez venza tu membresía, no podrás reservar nuevas clases hasta que adquieras un nuevo plan.
            </p>

            <p>Para renovar tu membresía o mejorar a un plan superior, ingresa a tu panel de usuario y ve a la sección "Mi Membresía".</p>

            <p style="text-align: center; margin-top: 30px;">
              <a href="${loginUrl}" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">
                Ir a GymManager
              </a>
            </p>

            <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">

            <p style="color: #666; font-size: 12px;">
              Este es un mensaje automático de GymManager. Si tienes dudas, contacta con el administrador.
            </p>
          </div>
        </div>
      `
  };

  return sendEmail(mailOptions, "membership-expiration");
};

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const formatDate = (date) => {
  const dateOnly = date instanceof Date
    ? date.toISOString().slice(0, 10)
    : String(date).slice(0, 10);

  return new Date(`${dateOnly}T00:00:00Z`)
  .toLocaleDateString("es-AR", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
};

const buildTrialConversionEmail = ({ userEmail, userName, expirationDate }) => {
  const loginUrl = getFrontendLoginUrl();
  if (!loginUrl) return null;
  return {
    from: process.env.GMAIL_SENDER,
    to: userEmail,
    subject: "🏋️ ¿Te gustó la experiencia?",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #f97316 0%, #c2410c 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
          <h1 style="margin: 0;">¿Te gustó la experiencia?</h1>
        </div>
        <div style="background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px;">
          <p>Hola <strong>${escapeHtml(userName)}</strong>,</p>
          <p>Tu Día de prueba venció el <strong>${formatDateTime(expirationDate)}</strong>.</p>
          <p>Elegí una membresía paga para seguir reservando clases y entrenando con nosotros.</p>
          <p style="text-align: center; margin-top: 30px;"><a href="${loginUrl}" style="background: #f97316; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">Ingresar a GymManager</a></p>
        </div>
      </div>
    `,
  };
};

const sendTrialConversionEmail = async (details) => {
  const email = buildTrialConversionEmail(details);
  if (!email) {
    logEmailFailure("trial-conversion", EMAIL_ERROR_CODES.NOT_CONFIGURED);
    return { success: false, error: EMAIL_ERROR_CODES.NOT_CONFIGURED };
  }
  return sendEmail(email, "trial-conversion");
};

const buildMembershipConfirmationEmail = ({ userEmail, userName, plan, startDate, expirationDate }) => {
  const planName = escapeHtml(plan.plan_type);
  const benefits = escapeHtml(plan.benefits || "Sin beneficios adicionales especificados");
  const classLimit = plan.class_limit == null ? "Sin limite" : `${plan.class_limit} reservas futuras`;
  const price = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(Number(plan.cost || 0));

  return {
    from: process.env.GMAIL_SENDER,
    to: userEmail,
    subject: "✅ Confirmacion de tu membresia GymManager",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: linear-gradient(135deg, #2f855a 0%, #276749 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
          <h1 style="margin: 0;">¡Membresia confirmada!</h1>
          <p style="margin: 10px 0 0 0;">Ya podes disfrutar de tu plan.</p>
        </div>
        <div style="background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px;">
          <p>Hola <strong>${escapeHtml(userName)}</strong>,</p>
          <p>Tu plan <strong>${planName}</strong> fue asignado correctamente.</p>
          <table style="width: 100%; border-collapse: collapse; background: white;">
            <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;"><strong>Inicio</strong></td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${formatDateTime(startDate)}</td></tr>
            <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;"><strong>Vencimiento</strong></td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${formatDateTime(expirationDate)}</td></tr>
            <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;"><strong>Precio</strong></td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${price}</td></tr>
            <tr><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;"><strong>Limite de reservas</strong></td><td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(classLimit)}</td></tr>
            <tr><td style="padding: 10px;"><strong>Beneficios</strong></td><td style="padding: 10px;">${benefits}</td></tr>
          </table>
          <p style="color: #666; font-size: 12px; margin-top: 30px;">Este es un mensaje automatico de GymManager.</p>
        </div>
      </div>
    `,
  };
};

const sendMembershipConfirmationEmail = async (details) => {
  const result = await sendEmail(
    buildMembershipConfirmationEmail(details),
    "membership-confirmation"
  );
  return result.success;
};

const formatClassTime = (value) => String(value || "").slice(0, 5);

const buildClassCancellationEmail = ({ userEmail, userName, className, classDate, startTime, endTime }) => ({
  from: process.env.GMAIL_SENDER,
  to: userEmail,
  subject: "⚠️ Tu reserva fue cancelada",
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background: linear-gradient(135deg, #dd6b20 0%, #c05621 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="margin: 0;">Clase cancelada</h1>
        <p style="margin: 10px 0 0 0;">Tu reserva ya no está activa.</p>
      </div>
      <div style="background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px;">
        <p>Hola <strong>${escapeHtml(userName)}</strong>,</p>
        <p>Lamentamos avisarte que la clase <strong>${escapeHtml(className)}</strong> del <strong>${formatDate(classDate)}</strong> de ${formatClassTime(startTime)} a ${formatClassTime(endTime)} fue desactivada, por lo que tu reserva se canceló.</p>
        <p>La cancelación no consume tu límite de reservas: podés reservar otra clase desde tu panel.</p>
        <p style="color: #666; font-size: 12px; margin-top: 30px;">Este es un mensaje automatico de GymManager.</p>
      </div>
    </div>
  `,
});

const sendClassCancellationEmail = async (details) => {
  const result = await sendEmail(
    buildClassCancellationEmail(details),
    "class-cancellation"
  );
  return result.success;
};

module.exports = {
  buildClassCancellationEmail,
  sendClassCancellationEmail,
  sendMembershipExpirationEmail,
  buildTrialConversionEmail,
  sendTrialConversionEmail,
  buildMembershipConfirmationEmail,
  sendMembershipConfirmationEmail,
  EMAIL_ERROR_CODES,
  isEmailConfigured,
  buildRawEmail,
  createGmailClient,
  createEmailSender,
  getFrontendLoginUrl,
};
