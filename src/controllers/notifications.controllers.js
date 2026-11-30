const pool = require("../db");
const {
  sendMembershipExpirationEmail,
  sendTrialConversionEmail,
  EMAIL_ERROR_CODES,
} = require("../services/emailService");

const MEMBERSHIP_EXPIRATION_NOTIFICATION = "membership_expiration";
const TRIAL_CONVERSION_NOTIFICATION = "trial_conversion";
const DEFAULT_REMINDER_WINDOW_MINUTES = 1440;
const DEFAULT_TRIAL_REMINDER_WINDOW_MINUTES = 15;
const EMAIL_DELIVERY_FAILED_MESSAGE = "No se pudo enviar el correo.";
const EMAIL_PROVIDER_NOT_CONFIGURED_MESSAGE = "El servicio de correo no está configurado.";
const NOTIFICATION_RUN_FAILED_MESSAGE = "No se pudieron procesar las notificaciones de membresía.";

const getSafeEmailErrorMessage = (code) => code === EMAIL_ERROR_CODES.NOT_CONFIGURED
  ? EMAIL_PROVIDER_NOT_CONFIGURED_MESSAGE
  : EMAIL_DELIVERY_FAILED_MESSAGE;

const getWindowMinutes = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 1440
    ? parsed
    : fallback;
};

const getReminderWindowMinutes = (value = process.env.MEMBERSHIP_EXPIRATION_REMINDER_WINDOW_MINUTES) =>
  getWindowMinutes(value, DEFAULT_REMINDER_WINDOW_MINUTES);

const getTrialReminderWindowMinutes = (value = process.env.TRIAL_EXPIRATION_REMINDER_WINDOW_MINUTES) =>
  getWindowMinutes(value, DEFAULT_TRIAL_REMINDER_WINDOW_MINUTES);

const getExpirationWindow = (
  now = new Date(),
  minutes = getReminderWindowMinutes(),
  trialMinutes = getTrialReminderWindowMinutes(),
) => {
  const startsAt = new Date(now);
  const endsAt = new Date(startsAt.getTime() + minutes * 60 * 1000);
  const trialEndsAt = new Date(startsAt.getTime() + trialMinutes * 60 * 1000);
  return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), trialEndsAt: trialEndsAt.toISOString() };
};

const sanitizeNotificationRun = (run) => ({
  ...run,
  error_message: run.error_message ? NOTIFICATION_RUN_FAILED_MESSAGE : null,
  failures: Array.isArray(run.failures)
    ? run.failures.map((failure) => ({ ...failure, error: EMAIL_DELIVERY_FAILED_MESSAGE }))
    : run.failures,
});

const getEligibleMemberships = async (db, { startsAt, endsAt, trialEndsAt }) => {
  const result = await db.query(
    `SELECT u.user_id, u.first_name, u.email, u.plan_expiration_date, p.plan_type
       FROM users u JOIN plans p ON u.plan_id = p.plan_id
      WHERE u.user_status = 'active' AND u.plan_id IS NOT NULL
        AND u.plan_expiration_date > $1
        AND (
          (p.is_trial = FALSE AND u.plan_expiration_date <= $2)
          OR (p.is_trial = TRUE AND u.plan_expiration_date <= $3)
        )
        AND u.email IS NOT NULL AND BTRIM(u.email) <> ''
      ORDER BY u.user_id ASC`,
    [startsAt, endsAt, trialEndsAt]
  );
  return result.rows;
};

const getExpiredTrialMemberships = async (db, now) => {
  const result = await db.query(
    `SELECT u.user_id, u.first_name, u.email, u.plan_expiration_date, p.plan_type
       FROM users u JOIN plans p ON u.plan_id = p.plan_id
      WHERE u.user_status = 'active' AND p.is_trial = TRUE
        AND u.plan_expiration_date <= $1
        AND u.email IS NOT NULL AND BTRIM(u.email) <> ''
      ORDER BY u.user_id ASC`,
    [now]
  );
  return result.rows;
};

const updateRun = async (db, runId, values) => {
  await db.query(
    `UPDATE membership_notification_runs
        SET status = $2, processed_count = $3, sent_count = $4, failed_count = $5,
            skipped_count = $6, error_message = $7, completed_at = CURRENT_TIMESTAMP
      WHERE notification_run_id = $1`,
    [runId, values.status, values.processed, values.sent, values.failed, values.skipped, values.error || null]
  );
};

const claimAndSend = async ({ db, runId, user, notificationType, send }) => {
  const claimResult = await db.query(
    `INSERT INTO membership_notification_deliveries
      (notification_run_id, user_id, notification_type, expiration_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, notification_type, expiration_at) DO NOTHING
     RETURNING membership_notification_delivery_id`,
    [runId, user.user_id, notificationType, user.plan_expiration_date]
  );
  if (!claimResult.rows.length) return { skipped: 1, sent: 0, failed: 0 };

  const deliveryId = claimResult.rows[0].membership_notification_delivery_id;
  let emailResult;
  try {
    emailResult = await send(user);
  } catch {
    emailResult = { success: false, error: EMAIL_ERROR_CODES.SEND_FAILED };
  }
  if (emailResult?.success === true) {
    await db.query(
      `UPDATE membership_notification_deliveries
          SET delivery_status = 'sent', completed_at = CURRENT_TIMESTAMP
        WHERE membership_notification_delivery_id = $1`,
      [deliveryId]
    );
    return { skipped: 0, sent: 1, failed: 0 };
  }
  await db.query(
    `UPDATE membership_notification_deliveries
        SET delivery_status = 'failed', error_message = $2, completed_at = CURRENT_TIMESTAMP
      WHERE membership_notification_delivery_id = $1`,
    [deliveryId, getSafeEmailErrorMessage(emailResult?.error)]
  );
  return { skipped: 0, sent: 0, failed: 1 };
};

const runMembershipExpirationNotifications = async ({
  db = pool,
  sendEmail = sendMembershipExpirationEmail,
  sendTrialConversion = sendTrialConversionEmail,
  dryRun = false,
  trigger = "scheduled",
  now = new Date(),
  reminderWindowMinutes = getReminderWindowMinutes(),
  trialReminderWindowMinutes = getTrialReminderWindowMinutes(),
} = {}) => {
  const window = getExpirationWindow(now, reminderWindowMinutes, trialReminderWindowMinutes);
  let runId = null;
  let processed = 0;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  try {
    if (dryRun) {
      const [candidates, expiredTrials] = await Promise.all([
        getEligibleMemberships(db, window),
        getExpiredTrialMemberships(db, window.startsAt),
      ]);
      return { success: true, dryRun: true, window, candidates, expiredTrials, processed, sent, failed, skipped };
    }
    const runResult = await db.query(
      `INSERT INTO membership_notification_runs (notification_type, target_expiration_at, trigger)
       VALUES ($1, $2, $3) RETURNING notification_run_id`,
      [MEMBERSHIP_EXPIRATION_NOTIFICATION, window.endsAt, trigger]
    );
    runId = runResult.rows[0].notification_run_id;
    const candidates = await getEligibleMemberships(db, window);
    const expiredTrials = await getExpiredTrialMemberships(db, window.startsAt);
    processed = candidates.length + expiredTrials.length;
    for (const user of candidates) {
      const result = await claimAndSend({
        db, runId, user, notificationType: MEMBERSHIP_EXPIRATION_NOTIFICATION,
        send: (candidate) => sendEmail(candidate.email, candidate.first_name || candidate.user_id, candidate.plan_type, candidate.plan_expiration_date),
      });
      sent += result.sent; failed += result.failed; skipped += result.skipped;
    }
    for (const user of expiredTrials) {
      const result = await claimAndSend({
        db, runId, user, notificationType: TRIAL_CONVERSION_NOTIFICATION,
        send: (candidate) => sendTrialConversion({ userEmail: candidate.email, userName: candidate.first_name || candidate.user_id, expirationDate: candidate.plan_expiration_date }),
      });
      sent += result.sent; failed += result.failed; skipped += result.skipped;
    }
    await updateRun(db, runId, { status: "completed", processed, sent, failed, skipped });
    return { success: true, runId, window, processed, sent, failed, skipped };
  } catch {
    console.error("[notifications] membership-expiration run failed");
    if (runId) {
      try { await updateRun(db, runId, { status: "failed", processed, sent, failed, skipped, error: NOTIFICATION_RUN_FAILED_MESSAGE }); }
      catch { console.error("[notifications] unable to record membership-expiration run failure"); }
    }
    return { success: false, runId, window, processed, sent, failed, skipped, error: NOTIFICATION_RUN_FAILED_MESSAGE };
  }
};

const sendMembershipExpirationNotifications = async (req, res) => {
  const result = await runMembershipExpirationNotifications({ trigger: "manual" });
  const message = result.success
    ? `Notificaciones procesadas: ${result.sent} enviadas, ${result.failed} fallidas, ${result.skipped} omitidas`
    : "Error al procesar las notificaciones de membresía";
  if (res) res.status(result.success ? 200 : 500).json({ message, ...result });
  return result;
};

const listMembershipExpirationNotificationRuns = async (req, res, db) => {
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 && requestedLimit <= 100 ? requestedLimit : 20;
  try {
    const result = await db.query(
      `SELECT r.notification_run_id, r.notification_type, r.target_expiration_at, r.trigger,
              r.status, r.processed_count, r.sent_count, r.failed_count, r.skipped_count,
              r.error_message, r.started_at, r.completed_at,
              COALESCE(json_agg(json_build_object(
                'deliveryId', d.membership_notification_delivery_id, 'userId', d.user_id,
                'email', u.email, 'status', d.delivery_status, 'error', d.error_message,
                'createdAt', d.created_at, 'completedAt', d.completed_at
              ) ORDER BY d.created_at DESC) FILTER (WHERE d.delivery_status = 'failed'), '[]'::json) AS failures
         FROM membership_notification_runs r
         LEFT JOIN membership_notification_deliveries d ON d.notification_run_id = r.notification_run_id
         LEFT JOIN users u ON u.user_id = d.user_id
        GROUP BY r.notification_run_id
        ORDER BY r.started_at DESC
        LIMIT $1`,
      [limit]
    );
    return res.json({ runs: result.rows.map(sanitizeNotificationRun) });
  } catch {
    console.error("[notifications] unable to list membership-expiration runs");
    return res.status(500).json({ error: "Error al obtener las ejecuciones de notificaciones" });
  }
};

const getMembershipExpirationNotificationRuns = (req, res) => listMembershipExpirationNotificationRuns(req, res, pool);

module.exports = {
  MEMBERSHIP_EXPIRATION_NOTIFICATION,
  TRIAL_CONVERSION_NOTIFICATION,
  DEFAULT_REMINDER_WINDOW_MINUTES,
  DEFAULT_TRIAL_REMINDER_WINDOW_MINUTES,
  EMAIL_DELIVERY_FAILED_MESSAGE,
  EMAIL_PROVIDER_NOT_CONFIGURED_MESSAGE,
  NOTIFICATION_RUN_FAILED_MESSAGE,
  getReminderWindowMinutes,
  getTrialReminderWindowMinutes,
  getExpirationWindow,
  getEligibleMemberships,
  getExpiredTrialMemberships,
  runMembershipExpirationNotifications,
  sendMembershipExpirationNotifications,
  getMembershipExpirationNotificationRuns,
  listMembershipExpirationNotificationRuns,
};
