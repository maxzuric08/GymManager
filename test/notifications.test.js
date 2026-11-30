const test = require("node:test");
const assert = require("node:assert/strict");
const {
  EMAIL_DELIVERY_FAILED_MESSAGE,
  getExpirationWindow,
  getReminderWindowMinutes,
  getTrialReminderWindowMinutes,
  listMembershipExpirationNotificationRuns,
  runMembershipExpirationNotifications,
} = require("../src/controllers/notifications.controllers");
const initializeScheduledTasks = require("../src/scheduledTasks");

const expiringUser = { user_id: 17, first_name: "Ana", email: "ana@example.com", plan_type: "Mensual", plan_expiration_date: "2026-11-15T12:10:00.000Z" };
const expiredTrial = { user_id: 18, first_name: "Beto", email: "beto@example.com", plan_type: "Día de prueba", plan_expiration_date: "2026-11-15T11:59:00.000Z" };

function notificationDb({ reminders = [], trials = [], claim = true, sendFails = false } = {}) {
  const calls = [];
  return {
    calls,
    query: async (sql, params = []) => {
      calls.push({ sql, params });
      if (/INSERT INTO membership_notification_runs/.test(sql)) return { rows: [{ notification_run_id: 8 }] };
      if (/AND p\.is_trial = TRUE/.test(sql)) return { rows: trials };
      if (/plan_expiration_date > \$1/.test(sql)) return { rows: reminders };
      if (/INSERT INTO membership_notification_deliveries/.test(sql)) return { rows: claim ? [{ membership_notification_delivery_id: 22 }] : [] };
      return { rows: [], rowCount: sendFails ? 0 : 1 };
    },
  };
}

test("usa ventanas separadas para planes normales y el trial", () => {
  assert.equal(getReminderWindowMinutes(undefined), 1440);
  assert.equal(getReminderWindowMinutes("5"), 5);
  assert.equal(getTrialReminderWindowMinutes(undefined), 15);
  assert.deepEqual(getExpirationWindow(new Date("2026-11-15T12:00:00Z"), 1440, 15), {
    startsAt: "2026-11-15T12:00:00.000Z", endsAt: "2026-11-16T12:00:00.000Z", trialEndsAt: "2026-11-15T12:15:00.000Z",
  });
});

test("la simulación consulta aviso y conversión sin enviar ni escribir auditoría", async () => {
  const db = notificationDb({ reminders: [expiringUser], trials: [expiredTrial] });
  const result = await runMembershipExpirationNotifications({ db, dryRun: true, now: new Date("2026-11-15T12:00:00Z") });
  assert.equal(result.success, true);
  assert.deepEqual(result.candidates, [expiringUser]);
  assert.deepEqual(result.expiredTrials, [expiredTrial]);
  assert.equal(db.calls.length, 2);
});

test("envía aviso y conversión una sola vez por vencimiento", async () => {
  const db = notificationDb({ reminders: [expiringUser], trials: [expiredTrial] });
  let reminders = 0;
  let conversions = 0;
  const result = await runMembershipExpirationNotifications({
    db, now: new Date("2026-11-15T12:00:00Z"),
    sendEmail: async () => { reminders++; return { success: true }; },
    sendTrialConversion: async () => { conversions++; return { success: true }; },
  });
  assert.deepEqual({ sent: result.sent, failed: result.failed, skipped: result.skipped }, { sent: 2, failed: 0, skipped: 0 });
  assert.equal(reminders, 1);
  assert.equal(conversions, 1);
});

test("omite entregas previamente reclamadas", async () => {
  const db = notificationDb({ reminders: [expiringUser], trials: [expiredTrial], claim: false });
  const result = await runMembershipExpirationNotifications({ db, now: new Date("2026-11-15T12:00:00Z") });
  assert.deepEqual({ sent: result.sent, failed: result.failed, skipped: result.skipped }, { sent: 0, failed: 0, skipped: 2 });
});

test("registra fallos de correo sin exponer el proveedor", async () => {
  const db = notificationDb({ reminders: [expiringUser] });
  const result = await runMembershipExpirationNotifications({
    db, now: new Date("2026-11-15T12:00:00Z"),
    sendEmail: async () => ({ success: false, error: "provider-detail" }),
  });
  assert.equal(result.failed, 1);
  const failedUpdate = db.calls.find((call) => /delivery_status = 'failed'/.test(call.sql));
  assert.deepEqual(failedUpdate.params, [22, EMAIL_DELIVERY_FAILED_MESSAGE]);
});

test("notifica y recién después limpia vencimientos en una única tarea", async () => {
  const schedules = [];
  const events = [];
  initializeScheduledTasks({
    cronClient: { schedule: (...args) => schedules.push(args) },
    db: {},
    runNotifications: async () => { events.push("notify"); return { success: true, sent: 0, failed: 0, skipped: 0 }; },
    expire: async () => { events.push("expire"); return 1; },
  });
  assert.equal(schedules[0][0], "*/15 * * * *");
  assert.equal(schedules.length, 1);
  assert.deepEqual(schedules[0][2], { timezone: "America/Argentina/Buenos_Aires", noOverlap: true });
  await schedules[0][1]();
  assert.deepEqual(events, ["notify", "expire"]);
});

test("el endpoint administrativo devuelve auditoría sanitizada", async () => {
  const db = { query: async () => ({ rows: [{ notification_run_id: 4, failures: [{ error: "provider-detail" }] }] }) };
  const response = { body: null, json(value) { this.body = value; return value; }, status() { return this; } };
  await listMembershipExpirationNotificationRuns({ query: {} }, response, db);
  assert.deepEqual(response.body, { runs: [{ notification_run_id: 4, failures: [{ error: EMAIL_DELIVERY_FAILED_MESSAGE }], error_message: null }] });
});
