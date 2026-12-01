require("dotenv").config();

const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const pool = require("../src/db");

const required = [
  "DEMO_ADMIN_USERNAME", "DEMO_ADMIN_PASSWORD",
  "DEMO_USER_USERNAME", "DEMO_USER_PASSWORD", "DEMO_USER_EMAIL", "DEMO_USER_DNI",
  "DEMO_MEMBER_USERNAME", "DEMO_MEMBER_PASSWORD", "DEMO_MEMBER_EMAIL", "DEMO_MEMBER_DNI",
  "DEMO_INSTRUCTOR_USERNAME", "DEMO_INSTRUCTOR_PASSWORD", "DEMO_NOTIFICATION_EMAIL",
];

function requiredEnvironment() {
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Faltan variables para el demo: ${missing.join(", ")}`);
}

function argentinaDate(daysAhead) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const date = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + daysAhead));
  return date.toISOString().slice(0, 10);
}

const argentinaTimestamp = (daysAhead) => `${argentinaDate(daysAhead)}T12:00:00-03:00`;

async function ensureBranch(client) {
  const current = await client.query("SELECT branch_id FROM branches WHERE location = 'Sede Central' ORDER BY branch_id LIMIT 1");
  if (current.rows[0]) return current.rows[0].branch_id;
  const legacy = await client.query("UPDATE branches SET location = 'Sede Central', size = 'Sede principal' WHERE location IN ('Pilar', 'Sede Demo', 'Centro Activo') RETURNING branch_id");
  if (legacy.rows[0]) return legacy.rows[0].branch_id;
  const created = await client.query("INSERT INTO branches (location, size) VALUES ('Sede Central', 'Sede principal') RETURNING branch_id");
  return created.rows[0].branch_id;
}

async function ensurePlan(client, plan) {
  const existing = await client.query("SELECT plan_id FROM plans WHERE plan_type = $1 ORDER BY plan_id LIMIT 1", [plan.type]);
  const fields = [plan.cost, plan.duration, plan.benefits, plan.limit, plan.includesPremium, plan.premiumMonthlyLimit ?? null, Boolean(plan.isTrial), plan.type];
  if (existing.rows[0]) {
    await client.query(
      `UPDATE plans SET cost = $1, duration = $2, benefits = $3, class_limit = $4, status = 'active',
         duration_value = 1, duration_unit = 'months', includes_premium = $5, premium_monthly_limit = $6, is_trial = $7 WHERE plan_type = $8`,
      fields,
    );
    return existing.rows[0].plan_id;
  }
  const created = await client.query(
    `INSERT INTO plans (plan_type, cost, duration, benefits, class_limit, status, duration_value, duration_unit, includes_premium, premium_monthly_limit, is_trial)
     VALUES ($1, $2, $3, $4, $5, 'active', 1, 'months', $6, $7, $8) RETURNING plan_id`,
    [plan.type, plan.cost, plan.duration, plan.benefits, plan.limit, plan.includesPremium, plan.premiumMonthlyLimit ?? null, Boolean(plan.isTrial)],
  );
  return created.rows[0].plan_id;
}

async function upsertUser(client, user) {
  const existing = await client.query(
    "SELECT user_id FROM users WHERE username = $1 OR dni = $2 ORDER BY user_id LIMIT 1",
    [user.username, user.dni],
  );
  if (existing.rows[0]) {
    const updated = await client.query(
      `UPDATE users SET branch_id=$1, plan_id=$2, username=$3, password=$4, dni=$5,
       first_name=$6, last_name=$7, email=$8, phone=$9, user_status='active',
       plan_expiration_date=$10 WHERE user_id=$11 RETURNING user_id`,
      [user.branchId, user.planId, user.username, user.password, user.dni, user.firstName,
        user.lastName, user.email, user.phone, user.expiration, existing.rows[0].user_id],
    );
    return updated.rows[0].user_id;
  }
  const result = await client.query(
    `INSERT INTO users (branch_id, plan_id, username, password, dni, first_name, last_name, email, phone, birth_date, user_status, plan_expiration_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'1992-03-15','active',$10)
     ON CONFLICT (username) DO UPDATE SET branch_id = EXCLUDED.branch_id, plan_id = EXCLUDED.plan_id,
       password = EXCLUDED.password, dni = EXCLUDED.dni, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name,
       email = EXCLUDED.email, phone = EXCLUDED.phone, user_status = EXCLUDED.user_status,
       plan_expiration_date = EXCLUDED.plan_expiration_date RETURNING user_id`,
    [user.branchId, user.planId, user.username, user.password, user.dni, user.firstName, user.lastName,
      user.email, user.phone, user.expiration],
  );
  return result.rows[0].user_id;
}

async function ensureCertificate(client, userId, adminId) {
  const existing = await client.query(
    "SELECT medical_certificate_id FROM medical_certificates WHERE user_id = $1 AND status IN ('pending', 'approved') ORDER BY medical_certificate_id LIMIT 1",
    [userId],
  );
  if (existing.rows[0]) {
    await client.query(
      `UPDATE medical_certificates SET file_name = 'apto-demo.pdf', mime_type = 'application/pdf', file_data = 'demo'::bytea,
       status = 'approved', rejection_reason = NULL, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = $2 WHERE medical_certificate_id = $1`,
      [existing.rows[0].medical_certificate_id, adminId],
    );
  } else {
    await client.query(
      `INSERT INTO medical_certificates (user_id, file_name, mime_type, file_data, status, reviewed_at, reviewed_by)
       VALUES ($1, 'apto-demo.pdf', 'application/pdf', 'demo'::bytea, 'approved', CURRENT_TIMESTAMP, $2)`,
      [userId, adminId],
    );
  }
}

async function upsertInstructor(client, instructor) {
  const existing = await client.query(
    "SELECT instructor_id FROM instructors WHERE username = $1 OR dni = $2 ORDER BY instructor_id LIMIT 1",
    [instructor.username, instructor.dni],
  );
  if (existing.rows[0]) {
    const updated = await client.query(
      `UPDATE instructors SET username=$1, password=$2, specialty=$3, email=$4, first_name=$5,
       last_name=$6, dni=$7, branch_id=$8, available_from=$9::time, available_to=$10::time,
       status=$11 WHERE instructor_id=$12 RETURNING instructor_id`,
      [instructor.username, instructor.password, instructor.specialty, instructor.email, instructor.firstName,
        instructor.lastName, instructor.dni, instructor.branchId, instructor.from, instructor.to,
        instructor.status, existing.rows[0].instructor_id],
    );
    return updated.rows[0].instructor_id;
  }
  const result = await client.query(
    `INSERT INTO instructors (username, password, specialty, email, first_name, last_name, dni, branch_id, available_from, available_to, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::time,$10::time,$11)
     ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password, specialty = EXCLUDED.specialty,
       email = EXCLUDED.email, first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, dni = EXCLUDED.dni,
       branch_id = EXCLUDED.branch_id, available_from = EXCLUDED.available_from, available_to = EXCLUDED.available_to,
       status = EXCLUDED.status RETURNING instructor_id`,
    [instructor.username, instructor.password, instructor.specialty, instructor.email, instructor.firstName,
      instructor.lastName, instructor.dni, instructor.branchId, instructor.from, instructor.to, instructor.status],
  );
  return result.rows[0].instructor_id;
}

async function upsertClass(client, gymClass) {
  const existing = await client.query(
    "SELECT class_id FROM classes WHERE instructor_id = $1 AND class_name = $2 ORDER BY class_id LIMIT 1",
    [gymClass.instructorId, gymClass.name],
  );
  const values = [gymClass.instructorId, gymClass.branchId, gymClass.name, gymClass.capacity, gymClass.start, gymClass.end,
    argentinaDate(gymClass.daysAhead), gymClass.status, gymClass.isPremium];
  if (existing.rows[0]) {
    await client.query(
      `UPDATE classes SET branch_id = $2, capacity = $3, start_time = $4::time, end_time = $5::time,
       class_date = $6::date, status = $7, is_premium = $8 WHERE class_id = $1`,
      [existing.rows[0].class_id, values[1], ...values.slice(3)],
    );
    return existing.rows[0].class_id;
  }
  const created = await client.query(
    `INSERT INTO classes (instructor_id, branch_id, class_name, capacity, start_time, end_time, class_date, status, is_premium)
     VALUES ($1,$2,$3,$4,$5::time,$6::time,$7::date,$8,$9) RETURNING class_id`, values,
  );
  return created.rows[0].class_id;
}

async function ensureBooking(client, userId, classId) {
  const existing = await client.query("SELECT booking_id FROM bookings WHERE user_id = $1 AND class_id = $2 ORDER BY booking_id LIMIT 1", [userId, classId]);
  if (existing.rows[0]) {
    await client.query("UPDATE bookings SET status = 'confirmed', cancellation_reason = NULL WHERE booking_id = $1", [existing.rows[0].booking_id]);
    return existing.rows[0].booking_id;
  }
  const created = await client.query("INSERT INTO bookings (user_id, class_id, status) VALUES ($1, $2, 'confirmed') RETURNING booking_id", [userId, classId]);
  return created.rows[0].booking_id;
}

async function ensurePayment(client, payment) {
  const values = [payment.userId, payment.planId, payment.amount, argentinaTimestamp(payment.expirationDays), payment.mpId,
    `demo-preference-${payment.key}`, payment.key];
  const existing = await client.query("SELECT payment_id FROM payments WHERE external_reference = $1", [payment.key]);
  if (existing.rows[0]) {
    await client.query(
      `UPDATE payments SET user_id=$1, plan_id=$2, amount=$3, payment_date=CURRENT_TIMESTAMP - INTERVAL '5 days', expiry_date=$4,
       payment_status='approved', payment_method='mercadopago_sandbox', mp_payment_id=$5, preference_id=$6,
       status_detail='approved', currency='ARS', approved_at=CURRENT_TIMESTAMP - INTERVAL '5 days', processed_at=CURRENT_TIMESTAMP - INTERVAL '5 days'
       WHERE payment_id=$7`, [...values.slice(0, 6), existing.rows[0].payment_id],
    );
  } else {
    await client.query(
      `INSERT INTO payments (user_id, plan_id, amount, payment_date, expiry_date, payment_status, payment_method, mp_payment_id,
       preference_id, external_reference, status_detail, currency, approved_at, processed_at)
       VALUES ($1,$2,$3,CURRENT_TIMESTAMP - INTERVAL '5 days',$4,'approved','mercadopago_sandbox',$5,$6,$7,'approved','ARS',CURRENT_TIMESTAMP - INTERVAL '5 days',CURRENT_TIMESTAMP - INTERVAL '5 days')`,
      values,
    );
  }
}

async function ensureNotificationRun(client, { userId, expirationDays, deliveryStatus, trigger }) {
  const existing = await client.query(
    `SELECT r.notification_run_id FROM membership_notification_runs r JOIN membership_notification_deliveries d
       ON d.notification_run_id = r.notification_run_id WHERE d.user_id = $1 AND d.notification_type = 'membership_expiration'
     ORDER BY r.notification_run_id LIMIT 1`, [userId],
  );
  const expiration = argentinaTimestamp(expirationDays);
  let runId = existing.rows[0]?.notification_run_id;
  const counts = [deliveryStatus === "sent" ? 1 : 0, deliveryStatus === "failed" ? 1 : 0];
  if (runId) {
    await client.query(
      `UPDATE membership_notification_runs SET target_expiration_at=$1, trigger=$2, status='completed', processed_count=1,
       sent_count=$3, failed_count=$4, skipped_count=0, error_message=NULL, completed_at=CURRENT_TIMESTAMP - INTERVAL '1 day'
       WHERE notification_run_id=$5`, [expiration, trigger, ...counts, runId],
    );
  } else {
    const created = await client.query(
      `INSERT INTO membership_notification_runs (notification_type,target_expiration_at,trigger,status,processed_count,sent_count,failed_count,skipped_count,started_at,completed_at)
       VALUES ('membership_expiration',$1,$2,'completed',1,$3,$4,0,CURRENT_TIMESTAMP - INTERVAL '1 day',CURRENT_TIMESTAMP - INTERVAL '1 day') RETURNING notification_run_id`,
      [expiration, trigger, ...counts],
    );
    runId = created.rows[0].notification_run_id;
  }
  const delivery = await client.query(
    "SELECT membership_notification_delivery_id FROM membership_notification_deliveries WHERE user_id = $1 AND notification_type = 'membership_expiration' ORDER BY membership_notification_delivery_id LIMIT 1",
    [userId],
  );
  const error = deliveryStatus === "failed" ? "Error de entrega demo" : null;
  if (delivery.rows[0]) {
    await client.query(
      `UPDATE membership_notification_deliveries SET notification_run_id=$1, expiration_at=$2, delivery_status=$3,
       error_message=$4, completed_at=CURRENT_TIMESTAMP - INTERVAL '1 day' WHERE membership_notification_delivery_id=$5`,
      [runId, expiration, deliveryStatus, error, delivery.rows[0].membership_notification_delivery_id],
    );
  } else {
    await client.query(
      `INSERT INTO membership_notification_deliveries (notification_run_id,user_id,notification_type,expiration_at,delivery_status,error_message,completed_at)
       VALUES ($1,$2,'membership_expiration',$3,$4,$5,CURRENT_TIMESTAMP - INTERVAL '1 day')`, [runId, userId, expiration, deliveryStatus, error],
    );
  }
}

async function seedDemo() {
  requiredEnvironment();
  const client = await pool.connect();
  try {
    const [adminPassword, checkoutPassword, memberPassword, instructorPassword, supportPassword] = await Promise.all([
      bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD, 10), bcrypt.hash(process.env.DEMO_USER_PASSWORD, 10),
      bcrypt.hash(process.env.DEMO_MEMBER_PASSWORD, 10), bcrypt.hash(process.env.DEMO_INSTRUCTOR_PASSWORD, 10),
      bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
    ]);
    await client.query("BEGIN");
    const admin = await client.query(
      `INSERT INTO administrators (username,password,hierarchy,first_name,last_name,email)
       VALUES ($1,$2,'superadmin','Mariana','Gómez','mariana.gomez@gymmanager.test')
       ON CONFLICT (username) DO UPDATE SET password=EXCLUDED.password,email=EXCLUDED.email RETURNING admin_id`,
      [process.env.DEMO_ADMIN_USERNAME, adminPassword],
    );
    const adminId = admin.rows[0].admin_id;
    const branchId = await ensureBranch(client);
    const basicPlanId = await ensurePlan(client, { type: "Básico", cost: 18000, duration: "1 mes", benefits: "Clases estándar y hasta 4 reservas futuras activas", limit: 4, includesPremium: false });
    const plusPlanId = await ensurePlan(client, { type: "Plus", cost: 26000, duration: "1 mes", benefits: "Clases estándar sin límite y hasta 5 clases premium por mes", limit: null, includesPremium: true, premiumMonthlyLimit: 5 });
    const premiumPlanId = await ensurePlan(client, { type: "Premium", cost: 32000, duration: "1 mes", benefits: "Clases estándar y premium, con reservas futuras sin límite", limit: null, includesPremium: true });
    const trialPlanId = await ensurePlan(client, { type: "Día de prueba", cost: 0, duration: "1 día", benefits: "Acceso de prueba para validar el circuito de alta y correos", limit: 1, includesPremium: false, isTrial: true });
    await client.query("INSERT INTO plan_branch (plan_id, branch_id) VALUES ($1,$5),($2,$5),($3,$5),($4,$5) ON CONFLICT DO NOTHING", [basicPlanId, plusPlanId, premiumPlanId, trialPlanId, branchId]);
    await client.query("UPDATE users SET plan_id = $1 WHERE plan_id IN (SELECT plan_id FROM plans WHERE plan_type = 'Demo mensual')", [basicPlanId]);
    await client.query("UPDATE payments SET plan_id = $1 WHERE plan_id IN (SELECT plan_id FROM plans WHERE plan_type = 'Demo mensual')", [basicPlanId]);
    await client.query("DELETE FROM plans WHERE plan_type = 'Demo mensual'");

    const instructors = {};
    const instructorFixtures = [
      { key: "yoga", username: process.env.DEMO_INSTRUCTOR_USERNAME, password: instructorPassword, firstName: "Sofía", lastName: "Romero", specialty: "Yoga y movilidad", email: "sofia.romero@gymmanager.test", dni: "30111222", from: "08:00", to: "13:00", status: "active" },
      { key: "functional", username: "valentina.diaz", password: supportPassword, firstName: "Valentina", lastName: "Díaz", specialty: "Entrenamiento funcional y spinning", email: "valentina.diaz@gymmanager.test", dni: "31222333", from: "17:00", to: "21:00", status: "active" },
      { key: "pilates", username: "martin.suarez", password: supportPassword, firstName: "Martín", lastName: "Suárez", specialty: "Pilates y rehabilitación funcional", email: "martin.suarez@gymmanager.test", dni: "32333444", from: "18:00", to: "21:00", status: "active" },
      { key: "inactive", username: "lucas.mendez", password: supportPassword, firstName: "Lucas", lastName: "Méndez", specialty: "Cross training", email: "lucas.mendez@gymmanager.test", dni: "33444555", from: "08:00", to: "12:00", status: "inactive" },
    ];
    for (const fixture of instructorFixtures) instructors[fixture.key] = await upsertInstructor(client, { ...fixture, branchId });

    const users = {};
    const userFixtures = [
      { key: "checkout", username: process.env.DEMO_USER_USERNAME, password: checkoutPassword, dni: process.env.DEMO_USER_DNI, email: process.env.DEMO_USER_EMAIL, firstName: "Socio", lastName: "Sin Plan", planId: null, expiration: null },
      { key: "active", username: process.env.DEMO_MEMBER_USERNAME, password: memberPassword, dni: process.env.DEMO_MEMBER_DNI, email: process.env.DEMO_MEMBER_EMAIL, firstName: "Socio", lastName: "Activo", planId: plusPlanId, expiration: argentinaTimestamp(30) },
      { key: "expiring", username: "bruno.silva", password: supportPassword, dni: "40111003", email: process.env.DEMO_NOTIFICATION_EMAIL, firstName: "Bruno", lastName: "Silva", planId: basicPlanId, expiration: argentinaTimestamp(1) },
      { key: "expired", username: "elena.torres", password: supportPassword, dni: "40111004", email: process.env.DEMO_NOTIFICATION_EMAIL, firstName: "Elena", lastName: "Torres", planId: basicPlanId, expiration: argentinaTimestamp(-2) },
      ...[1, 2, 3, 4].map((n) => ({ key: `history${n}`, username: ["tomas.herrera", "camila.vega", "diego.fuentes", "julia.castro"][n - 1], password: supportPassword, dni: `4011100${4 + n}`, email: `${["tomas.herrera", "camila.vega", "diego.fuentes", "julia.castro"][n - 1]}@gymmanager.test`, firstName: ["Tomás", "Camila", "Diego", "Julia"][n - 1], lastName: ["Herrera", "Vega", "Fuentes", "Castro"][n - 1], planId: premiumPlanId, expiration: argentinaTimestamp(20) })),
    ];
    for (const fixture of userFixtures) users[fixture.key] = await upsertUser(client, { ...fixture, branchId, phone: `11111111${fixture.dni.slice(-1)}` });
    for (const key of ["active", "history1", "history2", "history3", "history4"]) await ensureCertificate(client, users[key], adminId);

    const classes = {};
    const classFixtures = [
      { key: "yoga1", instructorId: instructors.yoga, name: "Yoga Integral - Lunes", capacity: 12, start: "09:00", end: "10:00", daysAhead: 2, status: "active", isPremium: false },
      { key: "yoga2", instructorId: instructors.yoga, name: "Yoga Integral - Lunes siguiente", capacity: 12, start: "09:00", end: "10:00", daysAhead: 9, status: "active", isPremium: false },
      { key: "yoga3", instructorId: instructors.yoga, name: "Yoga Integral - Lunes siguiente 2", capacity: 12, start: "09:00", end: "10:00", daysAhead: 16, status: "scheduled", isPremium: false },
      { key: "functional", instructorId: instructors.functional, name: "Entrenamiento Funcional", capacity: 10, start: "18:00", end: "19:00", daysAhead: 3, status: "active", isPremium: false },
      { key: "pilates", instructorId: instructors.pilates, name: "Pilates Mat", capacity: 8, start: "19:00", end: "20:00", daysAhead: 4, status: "active", isPremium: false },
      { key: "full", instructorId: instructors.functional, name: "Spinning Premium", capacity: 4, start: "19:00", end: "20:00", daysAhead: 5, status: "active", isPremium: true },
      { key: "historyYoga", instructorId: instructors.yoga, name: "Yoga Integral - historial", capacity: 12, start: "09:00", end: "10:00", daysAhead: -7, status: "active", isPremium: false },
      { key: "historyFunctional", instructorId: instructors.functional, name: "Entrenamiento Funcional - historial", capacity: 10, start: "18:00", end: "19:00", daysAhead: -3, status: "active", isPremium: false },
      { key: "inactive", instructorId: instructors.inactive, name: "Cross Training", capacity: 8, start: "10:00", end: "11:00", daysAhead: 6, status: "scheduled", isPremium: false },
    ];
    for (const fixture of classFixtures) classes[fixture.key] = await upsertClass(client, { ...fixture, branchId });

    const bookings = {};
    for (const [key, userKey, classKey] of [["active", "active", "yoga1"], ["full1", "history1", "full"], ["full2", "history2", "full"], ["full3", "history3", "full"], ["full4", "history4", "full"], ["historic1", "history1", "historyYoga"], ["historic2", "history2", "historyYoga"], ["historic3", "history3", "historyFunctional"], ["historic4", "history4", "historyFunctional"]]) {
      bookings[key] = await ensureBooking(client, users[userKey], classes[classKey]);
    }
    for (const [key, status, notes, instructorId] of [["historic1", "present", "Asistencia confirmada", instructors.yoga], ["historic2", "late", "Llegó unos minutos tarde", instructors.yoga], ["historic3", "absent", "Ausencia registrada", null], ["historic4", "excused", "Justificación cargada", null]]) {
      const classKey = key === "historic1" || key === "historic2" ? "historyYoga" : "historyFunctional";
      await client.query(
        `INSERT INTO attendance (booking_id,class_id,check_in_time,status,marked_by_admin,marked_by_instructor,notes)
         VALUES ($1,$2,CASE WHEN $3 IN ('present','late') THEN CURRENT_TIMESTAMP - INTERVAL '3 days' ELSE NULL END,$3,$4,$5,$6)
         ON CONFLICT (booking_id) DO UPDATE SET check_in_time=EXCLUDED.check_in_time,status=EXCLUDED.status,
         marked_by_admin=EXCLUDED.marked_by_admin,marked_by_instructor=EXCLUDED.marked_by_instructor,notes=EXCLUDED.notes`,
        [bookings[key], classes[classKey], status, instructorId ? null : adminId, instructorId, notes],
      );
    }
    await ensurePayment(client, { userId: users.active, planId: plusPlanId, amount: 26000, expirationDays: 30, mpId: "demo-mp-approved-active", key: "demo-payment-active" });
    await ensurePayment(client, { userId: users.expired, planId: basicPlanId, amount: 18000, expirationDays: -2, mpId: "demo-mp-approved-expired", key: "demo-payment-expired" });
    await ensureNotificationRun(client, { userId: users.expiring, expirationDays: 1, deliveryStatus: "sent", trigger: "manual" });
    await ensureNotificationRun(client, { userId: users.expired, expirationDays: -2, deliveryStatus: "failed", trigger: "scheduled" });
    await client.query(
      `UPDATE notifications SET message=$1,is_read=FALSE,priority='high' WHERE user_id=$2 AND notification_type='membership_expiration'`,
      ["Tu plan Básico vence pronto. Renovalo para seguir reservando clases.", users.expiring],
    );
    const notification = await client.query("SELECT notification_id FROM notifications WHERE user_id=$1 AND notification_type='membership_expiration' LIMIT 1", [users.expiring]);
    if (!notification.rows[0]) await client.query(
      "INSERT INTO notifications (user_id,notification_type,message,is_read,priority) VALUES ($1,'membership_expiration',$2,FALSE,'high')",
      [users.expiring, "Tu plan Básico vence pronto. Renovalo para seguir reservando clases."],
    );
    await client.query("COMMIT");
    console.log("✅ Escenario demo completo creado sin guardar contraseñas ni datos reales en el repositorio");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

seedDemo().then(() => pool.end()).catch(async (error) => {
  console.error("❌ Demo seed failed:", error.message);
  await pool.end().catch(() => {});
  process.exitCode = 1;
});
