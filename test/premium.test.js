const test = require("node:test");
const assert = require("node:assert/strict");

const pool = require("../src/db");
const { validatePlanInput, parseBooleanFlag } = require("../src/services/planRules");
const { createPlan, updatePlan } = require("../src/controllers/plans.controllers");
const { createBooking } = require("../src/controllers/bookings.controllers");
const { createClass, updateClass } = require("../src/controllers/classes.controllers");

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(value) { this.body = value; return value; },
});

const planBody = (override = {}) => ({
  plan_type: "Premium", cost: "28000", duration_value: "1", duration_unit: "months",
  class_limit: "", benefits: "Todo incluido", ...override,
});

// ---------------------------------------------------------------- reglas del plan

test("el plan define si incluye clases premium y por defecto no las incluye", () => {
  assert.equal(validatePlanInput(planBody({ includes_premium: true })).values.includes_premium, true);
  assert.equal(validatePlanInput(planBody({ includes_premium: "false" })).values.includes_premium, false);
  // No vino en el pedido: null (al crear queda en false, al editar se conserva).
  assert.equal(validatePlanInput(planBody()).values.includes_premium, null);
  assert.equal(parseBooleanFlag(""), null);
});

test("un valor que no es booleano se rechaza indicando el campo", () => {
  for (const invalid of ["si", 1, "yes", {}]) {
    const result = validatePlanInput(planBody({ includes_premium: invalid }));
    assert.equal(result.field, "includes_premium", `se rechaza ${JSON.stringify(invalid)}`);
  }
});

test("un límite premium mensual solo admite enteros positivos en planes premium", () => {
  assert.equal(validatePlanInput(planBody({ includes_premium: true, premium_monthly_limit: "5" })).values.premium_monthly_limit, 5);
  assert.equal(validatePlanInput(planBody({ includes_premium: true, premium_monthly_limit: "" })).values.premium_monthly_limit, null);
  assert.equal(validatePlanInput(planBody({ includes_premium: true, premium_monthly_limit: "0" })).field, "premium_monthly_limit");
  assert.equal(validatePlanInput(planBody({ includes_premium: false, premium_monthly_limit: "5" })).field, "premium_monthly_limit");
});

async function withDb(handler, run) {
  const originalQuery = pool.query;
  const calls = [];
  pool.query = async (sql, params) => { calls.push({ sql, params }); return handler(sql, params); };
  try { await run(); } finally { pool.query = originalQuery; }
  return calls;
}

test("crear un plan guarda includes_premium y al editar sin el campo se conserva", async () => {
  const created = createResponse();
  const createCalls = await withDb((sql) => (/INSERT/.test(sql) ? { rows: [{ plan_id: 9 }] } : { rows: [] }), async () => {
    await createPlan({ body: planBody({ includes_premium: true }) }, created);
  });
  assert.equal(created.statusCode, 201);
  const insert = createCalls.find((call) => /INSERT INTO plans/.test(call.sql));
  assert.match(insert.sql, /COALESCE\(\$9, FALSE\)/);
  assert.equal(insert.params[8], true);

  const updated = createResponse();
  const updateCalls = await withDb((sql) => {
    if (/SELECT plan_id, status/.test(sql)) return { rows: [{ plan_id: 5, status: "active" }] };
    if (/UPDATE plans/.test(sql)) return { rows: [{ plan_id: 5 }] };
    return { rows: [] };
  }, async () => {
    await updatePlan({ params: { id: "5" }, body: planBody() }, updated);
  });
  assert.equal(updated.statusCode, 200);
  const update = updateCalls.find((call) => /UPDATE plans/.test(call.sql));
  assert.match(update.sql, /includes_premium = COALESCE\(\$8, includes_premium\)/);
  assert.equal(update.params[7], null, "sin el campo, la base conserva el valor actual");
});

// ---------------------------------------------------------------- reserva

function bookingClient({ includesPremium, isPremium, premiumMonthlyLimit = null, premiumBookings = 0 }) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      if (/FROM users u/.test(sql)) {
        return { rows: [{
          user_status: "active", plan_id: 1, plan_expiration_date: "2099-01-01", plan_status: "active",
          class_limit: null, plan_type: includesPremium ? "Premium" : "Básico", includes_premium: includesPremium, premium_monthly_limit: premiumMonthlyLimit,
        }] };
      }
      if (/FROM medical_certificates/.test(sql)) return { rows: [{ status: "approved" }] };
      if (/FROM classes/.test(sql) && /FOR UPDATE/.test(sql)) {
        return { rows: [{
          class_id: 4, class_name: "Spinning Premium", capacity: 10, class_date: "2099-03-02",
          start_time: "20:00:00", end_time: "21:00:00", status: "active", is_premium: isPremium,
        }] };
      }
      if (/AS available/.test(sql)) return { rows: [{ available: true }] };
      if (/c\.is_premium = TRUE/.test(sql)) return { rows: [{ total: premiumBookings }] };
      if (/COUNT\(\*\)::integer AS booked/.test(sql)) return { rows: [{ booked: 0 }] };
      if (/INSERT INTO bookings/.test(sql)) return { rows: [{ booking_id: 1 }] };
      return { rows: [] };
    },
    release() {},
  };
}

async function book(options) {
  const originalConnect = pool.connect;
  const client = bookingClient(options);
  pool.connect = async () => client;
  const res = createResponse();
  try {
    await createBooking({ user: { id: 1 }, body: { class_id: 4 } }, res);
  } finally {
    pool.connect = originalConnect;
  }
  return { res, client };
}

test("un socio con plan Básico no puede reservar una clase premium y recibe un mensaje claro", async () => {
  const { res, client } = await book({ includesPremium: false, isPremium: true });
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "PREMIUM_REQUIRED");
  assert.match(res.body.error, /"Spinning Premium" es una clase premium y tu plan Básico no la incluye/);
  assert.ok(!client.queries.some((sql) => /INSERT INTO bookings/.test(sql)), "no se crea la reserva");
  assert.ok(client.queries.includes("ROLLBACK"), "la transacción se revierte");
});

test("un socio con plan Premium reserva la misma clase premium", async () => {
  const { res } = await book({ includesPremium: true, isPremium: true });
  assert.equal(res.statusCode, 201);
});

test("un plan Plus bloquea la sexta clase premium del mismo mes", async () => {
  const { res, client } = await book({ includesPremium: true, isPremium: true, premiumMonthlyLimit: 5, premiumBookings: 5 });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "PREMIUM_MONTHLY_LIMIT_REACHED");
  assert.equal(res.body.premium_monthly_limit, 5);
  assert.equal(res.body.premium_bookings, 5);
  assert.ok(!client.queries.some((sql) => /INSERT INTO bookings/.test(sql)));
});

test("un plan Plus permite una premium mientras no alcance su tope mensual", async () => {
  assert.equal((await book({ includesPremium: true, isPremium: true, premiumMonthlyLimit: 5, premiumBookings: 4 })).res.statusCode, 201);
});

test("las clases estándar siguen disponibles para ambos planes", async () => {
  assert.equal((await book({ includesPremium: false, isPremium: false })).res.statusCode, 201);
  assert.equal((await book({ includesPremium: true, isPremium: false })).res.statusCode, 201);
});

test("una clase o plan sin el dato (registros previos a la migración) se trata como estándar", async () => {
  assert.equal((await book({ includesPremium: undefined, isPremium: undefined })).res.statusCode, 201);
});

// ---------------------------------------------------------------- clases

test("el administrador puede marcar una clase como premium y un valor inválido se rechaza", async () => {
  const invalid = createResponse();
  await createClass({ body: { instructor_id: 1, branch_id: 1, class_name: "Yoga", capacity: 5, is_premium: "tal vez" } }, invalid);
  assert.equal(invalid.statusCode, 400);
  assert.match(invalid.body.error, /premium o estándar/);

  const invalidUpdate = createResponse();
  await updateClass({ params: { id: "3" }, body: { instructor_id: 1, branch_id: 1, class_name: "Yoga", capacity: 5, is_premium: 7 } }, invalidUpdate);
  assert.equal(invalidUpdate.statusCode, 400);
});
