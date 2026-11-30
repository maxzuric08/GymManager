const assert = require("node:assert/strict");
const test = require("node:test");

const {
  DEFAULT_OPENAI_TIMEOUT_MS,
  MAX_UPCOMING_CLASSES_PER_INSTRUCTOR,
  NO_INSTRUCTOR_RESULTS_MESSAGE,
  NO_RESULTS_MESSAGE,
  MAX_CATALOG_CLASSES,
  RecommendationProviderError,
  getAvailableFutureClasses,
  getAvailableFutureInstructors,
  getOpenAIClient,
  getRecommendations,
  getOpenAITimeoutMs,
} = require("../src/services/recommendations.service");
const { createRecommendationHandler } = require("../src/controllers/recommendations.controllers");
const { createRecommendationsRateLimiter } = require("../src/middleware/recommendationsRateLimit.middleware");

const availableClass = {
  class_id: 11,
  class_name: "Funcional",
  class_date: "2026-12-03",
  start_time: "18:00:00",
  end_time: "19:00:00",
  capacity: 10,
  instructor_id: 7,
  instructor_first_name: "Laura",
  instructor_last_name: "Paz",
  instructor_specialty: "Entrenamiento funcional",
  branch_location: "Pilar",
  booked_count: 8,
};

const secondAvailableClass = {
  ...availableClass,
  class_id: 12,
  class_name: "Yoga suave",
  class_date: "2026-12-04",
  start_time: "09:00:00",
  end_time: "10:00:00",
  booked_count: 3,
};

function databaseWith(rows) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows };
    },
  };
}

function providerWith(outputText) {
  const requests = [];
  return {
    requests,
    responses: {
      async create(request) {
        requests.push(request);
        return { output_text: outputText };
      },
    },
  };
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return body; },
  };
}

test("el catálogo consulta solo clases futuras, activas, con instructor activo y cupos", async () => {
  const db = databaseWith([availableClass]);

  const classes = await getAvailableFutureClasses(db);

  assert.equal(classes[0].available_slots, 2);
  assert.equal(classes[0].capacity, 10);
  assert.match(db.calls[0].sql, /c\.status IN \('active', 'scheduled'\)/);
  assert.match(db.calls[0].sql, /i\.status = 'active'/);
  assert.match(db.calls[0].sql, /COUNT\(b\.booking_id\).*< c\.capacity/s);
  assert.match(db.calls[0].sql, /c\.class_date > \(CURRENT_TIMESTAMP AT TIME ZONE/);
  assert.match(db.calls[0].sql, /LIMIT \$1/);
  assert.deepEqual(db.calls[0].params, [MAX_CATALOG_CLASSES]);
});

test("convierte IDs válidos del proveedor en datos canónicos del calendario", async () => {
  const db = databaseWith([availableClass]);
  const provider = providerWith(JSON.stringify({
    recommendations: [
      { class_id: 11, justification: "Coincide con tu horario y objetivo de fuerza." },
      { class_id: 999, justification: "No debe aparecer." },
      { class_id: 11, justification: "No debe duplicarse." },
    ],
  }));

  const result = await getRecommendations({
    message: "Busco fuerza después de las 17.",
    db,
    client: provider,
    model: "test-model",
  });

  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].class_id, 11);
  assert.equal(result.recommendations[0].available_slots, 2);
  assert.equal(result.recommendations[0].instructor.specialty, "Entrenamiento funcional");
  assert.equal(provider.requests[0].model, "test-model");
  assert.match(provider.requests[0].input[0].content, /CATÁLOGO DISPONIBLE/);
  assert.match(provider.requests[0].input[0].content, /"class_id":11/);
  assert.equal(provider.requests[0].text.format.type, "json_schema");
});

test("el catálogo de instructores agrupa solo sus próximas clases disponibles y limita el detalle", async () => {
  const classes = Array.from({ length: MAX_UPCOMING_CLASSES_PER_INSTRUCTOR + 1 }, (_, index) => ({
    ...availableClass,
    class_id: index + 1,
    class_date: `2026-12-${String(index + 3).padStart(2, "0")}`,
  }));
  classes.push({
    ...secondAvailableClass,
    instructor_id: 8,
    instructor_first_name: "Diego",
    instructor_last_name: "Ruiz",
  });

  const instructors = getAvailableFutureInstructors(classes);

  assert.equal(instructors.length, 2);
  assert.equal(instructors[0].instructor_id, 7);
  assert.equal(instructors[0].upcoming_classes.length, MAX_UPCOMING_CLASSES_PER_INSTRUCTOR);
  assert.equal(instructors[0].upcoming_classes[0].class_id, 1);
  assert.equal(instructors[1].instructor_id, 8);
  assert.equal(instructors[1].upcoming_classes[0].class_name, "Yoga suave");
});

test("convierte IDs válidos de instructor en datos canónicos y próximas clases reales", async () => {
  const provider = providerWith(JSON.stringify({
    recommendations: [
      { instructor_id: 7, justification: "Su especialidad coincide con lo que buscás." },
      { instructor_id: 999, justification: "No debe aparecer." },
      { instructor_id: 7, justification: "No debe duplicarse." },
    ],
  }));

  const result = await getRecommendations({
    message: "Busco un instructor de funcional",
    mode: "instructors",
    db: databaseWith([availableClass, secondAvailableClass]),
    client: provider,
  });

  assert.equal(result.mode, "instructors");
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].instructor_id, 7);
  assert.equal(result.recommendations[0].specialty, "Entrenamiento funcional");
  assert.deepEqual(result.recommendations[0].upcoming_classes.map((gymClass) => gymClass.class_id), [11, 12]);
  assert.match(provider.requests[0].input[0].content, /"instructor_id":7/);
  assert.deepEqual(provider.requests[0].text.format.schema.properties.recommendations.items.required, ["instructor_id", "justification"]);
});

test("no invoca al proveedor cuando no hay clases elegibles", async () => {
  const db = databaseWith([]);
  let providerCalled = false;

  const result = await getRecommendations({
    message: "Quiero pilates",
    db,
    client: { responses: { async create() { providerCalled = true; } } },
  });

  assert.equal(providerCalled, false);
  assert.equal(result.message, NO_RESULTS_MESSAGE);
  assert.deepEqual(result.recommendations, []);
});

test("no invoca al proveedor cuando no hay instructores elegibles", async () => {
  let providerCalled = false;
  const result = await getRecommendations({
    message: "Quiero yoga",
    mode: "instructors",
    db: databaseWith([]),
    client: { responses: { async create() { providerCalled = true; } } },
  });

  assert.equal(providerCalled, false);
  assert.equal(result.mode, "instructors");
  assert.equal(result.message, NO_INSTRUCTOR_RESULTS_MESSAGE);
  assert.deepEqual(result.recommendations, []);
});

test("un fallo, timeout o respuesta inválida del proveedor se traduce a un error seguro", async () => {
  const db = databaseWith([availableClass]);
  const unavailableProvider = { responses: { async create() { throw new Error("credential leaked"); } } };

  await assert.rejects(
    getRecommendations({ message: "Quiero cardio", db, client: unavailableProvider }),
    (error) => {
      assert(error instanceof RecommendationProviderError);
      assert.equal(error.status, 503);
      assert.doesNotMatch(error.message, /credential leaked/i);
      return true;
    },
  );

  const timeoutProvider = {
    responses: {
      async create() {
        const error = new Error("request timed out with secret");
        error.name = "APIConnectionTimeoutError";
        throw error;
      },
    },
  };
  await assert.rejects(
    getRecommendations({ message: "Quiero cardio", db, client: timeoutProvider }),
    (error) => {
      assert(error instanceof RecommendationProviderError);
      assert.match(error.message, /demoró más de lo esperado/i);
      assert.doesNotMatch(error.message, /secret/i);
      return true;
    },
  );

  await assert.rejects(
    getRecommendations({ message: "Quiero yoga", mode: "instructors", db, client: timeoutProvider }),
    (error) => error instanceof RecommendationProviderError && /demoró más de lo esperado/i.test(error.message),
  );

  await assert.rejects(
    getRecommendations({ message: "Quiero cardio", db, client: providerWith("no es JSON") }),
    RecommendationProviderError,
  );

  await assert.rejects(
    getRecommendations({ message: "Quiero yoga", mode: "instructors", db, client: unavailableProvider }),
    RecommendationProviderError,
  );
});

test("la configuración del cliente exige clave y usa un timeout seguro", () => {
  const originalKey = process.env.OPENAI_API_KEY;
  const originalTimeout = process.env.OPENAI_TIMEOUT_MS;
  delete process.env.OPENAI_API_KEY;
  process.env.OPENAI_TIMEOUT_MS = "invalido";

  try {
    assert.equal(getOpenAITimeoutMs(), DEFAULT_OPENAI_TIMEOUT_MS);
    assert.throws(
      () => getOpenAIClient(),
      (error) => error instanceof RecommendationProviderError
        && error.status === 503
        && /no están configuradas/i.test(error.message),
    );

    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_TIMEOUT_MS = "12345";
    assert.equal(getOpenAIClient().timeout, 12345);
  } finally {
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
    if (originalTimeout === undefined) delete process.env.OPENAI_TIMEOUT_MS;
    else process.env.OPENAI_TIMEOUT_MS = originalTimeout;
  }
});

test("el endpoint valida la consulta y devuelve el error entendible del proveedor", async () => {
  const handler = createRecommendationHandler({
    recommend: async () => { throw new RecommendationProviderError("timeout"); },
  });
  const invalidResponse = createResponse();
  await handler({ body: { message: " " } }, invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);

  const providerResponse = createResponse();
  await handler({ body: { message: "Busco yoga" } }, providerResponse);
  assert.equal(providerResponse.statusCode, 503);
  assert.match(providerResponse.body.error, /demoró más de lo esperado/i);

  const invalidModeResponse = createResponse();
  await handler({ body: { message: "Busco yoga", mode: "coach" } }, invalidModeResponse);
  assert.equal(invalidModeResponse.statusCode, 400);
  assert.match(invalidModeResponse.body.error, /modo de recomendación/i);
});

test("el endpoint conserva clases por defecto y propaga el modo de instructores", async () => {
  const calls = [];
  const handler = createRecommendationHandler({
    recommend: async (input) => {
      calls.push(input);
      return { mode: input.mode, recommendations: [] };
    },
  });

  await handler({ body: { message: "Busco cardio" } }, createResponse());
  await handler({ body: { message: "Busco yoga", mode: "instructors" } }, createResponse());

  assert.deepEqual(calls, [
    { message: "Busco cardio", mode: "classes" },
    { message: "Busco yoga", mode: "instructors" },
  ]);
});

test("limita las consultas de recomendaciones por socio", () => {
  let currentTime = 1_000;
  const limiter = createRecommendationsRateLimiter({ max: 2, windowMs: 60_000, now: () => currentTime });
  const req = { user: { id: 10 } };
  const response = createResponse();
  let nextCalls = 0;
  const next = () => { nextCalls += 1; };

  limiter(req, response, next);
  limiter(req, response, next);
  limiter(req, response, next);

  assert.equal(nextCalls, 2);
  assert.equal(response.statusCode, 429);
  assert.match(response.body.error, /límite de consultas/);

  currentTime += 60_001;
  limiter(req, response, next);
  assert.equal(nextCalls, 3);
});
