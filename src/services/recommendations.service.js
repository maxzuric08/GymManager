const OpenAI = require("openai");
const pool = require("../db");

const ARGENTINA_SQL_DATE = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::date";
const ARGENTINA_SQL_TIME = "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Buenos_Aires')::time";
const MAX_CATALOG_CLASSES = 100;
const MAX_RECOMMENDATIONS = 3;
const MAX_UPCOMING_CLASSES_PER_INSTRUCTOR = 3;
const DEFAULT_OPENAI_TIMEOUT_MS = 10_000;
const NO_RESULTS_MESSAGE = "No encontré clases con cupos disponibles que coincidan con tu consulta por ahora. Podés revisar la cartelera más tarde o probar con otro horario u objetivo.";
const NO_INSTRUCTOR_RESULTS_MESSAGE = "No encontré instructores con próximas clases disponibles que coincidan con tu consulta por ahora. Podés probar con otra especialidad u horario.";
const DISCLAIMER = "Esta sugerencia es orientativa y se basa en la oferta disponible del gimnasio.";

class RecommendationProviderError extends Error {
  constructor(reason = "unavailable") {
    const messages = {
      configuration: "Las recomendaciones no están configuradas en este momento. Consultá nuevamente más tarde.",
      timeout: "La consulta demoró más de lo esperado. Intentá nuevamente más tarde.",
      unavailable: "No pudimos generar una recomendación en este momento. Intentá nuevamente más tarde.",
    };

    super(messages[reason] || messages.unavailable);
    this.name = "RecommendationProviderError";
    this.status = 503;
  }
}

function getOpenAITimeoutMs(value = process.env.OPENAI_TIMEOUT_MS) {
  const timeout = Number(value);
  return Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_OPENAI_TIMEOUT_MS;
}

async function getAvailableFutureClasses(db = pool) {
  const result = await db.query(`
    SELECT c.class_id,
           c.class_name,
           c.class_date,
           c.start_time,
           c.end_time,
           c.capacity,
           i.instructor_id,
           i.first_name AS instructor_first_name,
           i.last_name AS instructor_last_name,
           i.specialty AS instructor_specialty,
           br.location AS branch_location,
           COUNT(b.booking_id) FILTER (WHERE b.status = 'confirmed')::integer AS booked_count
      FROM classes c
      JOIN instructors i ON i.instructor_id = c.instructor_id
 LEFT JOIN branches br ON br.branch_id = c.branch_id
 LEFT JOIN bookings b ON b.class_id = c.class_id
     WHERE c.status IN ('active', 'scheduled')
       AND i.status = 'active'
       AND (
         c.class_date > ${ARGENTINA_SQL_DATE}
         OR (c.class_date = ${ARGENTINA_SQL_DATE} AND c.start_time > ${ARGENTINA_SQL_TIME})
       )
  GROUP BY c.class_id, i.instructor_id, br.location
    HAVING c.capacity IS NULL
        OR COUNT(b.booking_id) FILTER (WHERE b.status = 'confirmed') < c.capacity
  ORDER BY c.class_date ASC, c.start_time ASC
  LIMIT $1
  `, [MAX_CATALOG_CLASSES]);

  return result.rows.map((gymClass) => ({
    ...gymClass,
    capacity: gymClass.capacity === null ? null : Number(gymClass.capacity),
    booked_count: Number(gymClass.booked_count),
    available_slots: gymClass.capacity === null
      ? null
      : Number(gymClass.capacity) - Number(gymClass.booked_count),
  }));
}

function buildCatalogContext(classes) {
  return classes.map((gymClass) => ({
    class_id: gymClass.class_id,
    clase: gymClass.class_name,
    fecha: String(gymClass.class_date).slice(0, 10),
    inicio: String(gymClass.start_time).slice(0, 5),
    fin: String(gymClass.end_time).slice(0, 5),
    cupos_disponibles: gymClass.available_slots,
    capacidad: gymClass.capacity,
    sede: gymClass.branch_location || null,
    instructor: {
      id: gymClass.instructor_id,
      nombre: [gymClass.instructor_first_name, gymClass.instructor_last_name].filter(Boolean).join(" ") || "Instructor asignado",
      especialidad: gymClass.instructor_specialty || null,
    },
  }));
}

function getAvailableFutureInstructors(classes) {
  const instructorsById = new Map();

  classes.forEach((gymClass) => {
    const instructorId = Number(gymClass.instructor_id);
    let instructor = instructorsById.get(instructorId);
    if (!instructor) {
      instructor = {
        instructor_id: gymClass.instructor_id,
        first_name: gymClass.instructor_first_name,
        last_name: gymClass.instructor_last_name,
        specialty: gymClass.instructor_specialty,
        branch_location: gymClass.branch_location,
        upcoming_classes: [],
      };
      instructorsById.set(instructorId, instructor);
    }

    if (instructor.upcoming_classes.length < MAX_UPCOMING_CLASSES_PER_INSTRUCTOR) {
      instructor.upcoming_classes.push({
        class_id: gymClass.class_id,
        class_name: gymClass.class_name,
        class_date: gymClass.class_date,
        start_time: gymClass.start_time,
        end_time: gymClass.end_time,
        capacity: gymClass.capacity,
        available_slots: gymClass.available_slots,
      });
    }
  });

  return [...instructorsById.values()];
}

function buildInstructorCatalogContext(instructors) {
  return instructors.map((instructor) => ({
    instructor_id: instructor.instructor_id,
    nombre: [instructor.first_name, instructor.last_name].filter(Boolean).join(" ") || "Instructor asignado",
    especialidad: instructor.specialty || null,
    sede: instructor.branch_location || null,
    proximas_clases: instructor.upcoming_classes.map((gymClass) => ({
      class_id: gymClass.class_id,
      clase: gymClass.class_name,
      fecha: String(gymClass.class_date).slice(0, 10),
      inicio: String(gymClass.start_time).slice(0, 5),
      fin: String(gymClass.end_time).slice(0, 5),
      cupos_disponibles: gymClass.available_slots,
    })),
  }));
}

function getOpenAIClient() {
  if (!process.env.OPENAI_API_KEY) {
    throw new RecommendationProviderError("configuration");
  }

  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    timeout: getOpenAITimeoutMs(),
  });
}

function getStructuredResponseFormat(mode = "classes") {
  const idField = mode === "instructors" ? "instructor_id" : "class_id";
  return {
    type: "json_schema",
    name: "gym_recommendations",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["recommendations"],
      properties: {
        recommendations: {
          type: "array",
          maxItems: 3,
          items: {
            type: "object",
            additionalProperties: false,
            required: [idField, "justification"],
            properties: {
              [idField]: { type: "integer" },
              justification: { type: "string" },
            },
          },
        },
      },
    },
  };
}

function buildDeveloperPrompt(catalog, mode = "classes") {
  const isInstructorMode = mode === "instructors";
  const idField = isInstructorMode ? "instructor_id" : "class_id";
  const resultLabel = isInstructorMode ? "instructores" : "clases";
  return [
    "Sos el asistente de recomendaciones de un gimnasio. Respondés siempre en castellano.",
    `Elegí únicamente ${idField} presentes en el catálogo. No inventes ${resultLabel}, horarios, cupos, instructores ni especialidades.`,
    "Priorizá la consulta del socio (objetivo, horario o preferencia) y devolvé entre una y tres alternativas. Si ninguna sirve, devolvé una lista vacía.",
    "La justificación debe ser breve, amable y referirse solo a la información provista.",
    `CATÁLOGO DISPONIBLE:\n${JSON.stringify(catalog)}`,
  ].join("\n\n");
}

function parseProviderRecommendations(outputText, candidatesById, mode = "classes") {
  let parsed;
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new RecommendationProviderError();
  }

  if (!Array.isArray(parsed?.recommendations)) {
    throw new RecommendationProviderError();
  }

  const usedIds = new Set();
  return parsed.recommendations.reduce((recommendations, item) => {
    if (recommendations.length === MAX_RECOMMENDATIONS) return recommendations;
    const id = Number(item?.[mode === "instructors" ? "instructor_id" : "class_id"]);
    const candidate = candidatesById.get(id);
    if (!candidate || usedIds.has(id) || typeof item?.justification !== "string") return recommendations;

    usedIds.add(id);
    if (mode === "instructors") {
      recommendations.push({
        ...candidate,
        upcoming_classes: candidate.upcoming_classes.map((gymClass) => ({ ...gymClass })),
        justification: item.justification.trim().slice(0, 280),
      });
    } else {
      recommendations.push({
        class_id: candidate.class_id,
        class_name: candidate.class_name,
        class_date: candidate.class_date,
        start_time: candidate.start_time,
        end_time: candidate.end_time,
        capacity: candidate.capacity,
        available_slots: candidate.available_slots,
        branch_location: candidate.branch_location,
        instructor: {
          instructor_id: candidate.instructor_id,
          first_name: candidate.instructor_first_name,
          last_name: candidate.instructor_last_name,
          specialty: candidate.instructor_specialty,
        },
        justification: item.justification.trim().slice(0, 280),
      });
    }
    return recommendations;
  }, []);
}

async function getRecommendations({ message, mode = "classes", db = pool, client, model = process.env.OPENAI_MODEL || "gpt-6-luna" }) {
  const availableClasses = await getAvailableFutureClasses(db);
  const candidates = mode === "instructors"
    ? getAvailableFutureInstructors(availableClasses)
    : availableClasses;
  const noResultsMessage = mode === "instructors" ? NO_INSTRUCTOR_RESULTS_MESSAGE : NO_RESULTS_MESSAGE;
  if (candidates.length === 0) {
    return { mode, disclaimer: DISCLAIMER, message: noResultsMessage, recommendations: [] };
  }

  const openai = client || getOpenAIClient();
  let response;
  try {
    response = await openai.responses.create({
      model,
      input: [
        {
          role: "developer",
          content: buildDeveloperPrompt(
            mode === "instructors" ? buildInstructorCatalogContext(candidates) : buildCatalogContext(candidates),
            mode,
          ),
        },
        { role: "user", content: message },
      ],
      text: { format: getStructuredResponseFormat(mode) },
    });
  } catch (error) {
    console.error("Recommendation provider request failed");
    const isTimeout = error?.name === "APIConnectionTimeoutError"
      || error?.name === "AbortError"
      || error?.code === "ETIMEDOUT";
    throw new RecommendationProviderError(isTimeout ? "timeout" : "unavailable");
  }

  const candidatesById = new Map(candidates.map((candidate) => [Number(mode === "instructors" ? candidate.instructor_id : candidate.class_id), candidate]));
  const recommendations = parseProviderRecommendations(response.output_text, candidatesById, mode);
  if (recommendations.length === 0) {
    return { mode, disclaimer: DISCLAIMER, message: noResultsMessage, recommendations: [] };
  }

  return {
    mode,
    disclaimer: DISCLAIMER,
    message: `Estas son las ${mode === "instructors" ? "personas instructoras" : "alternativas"} que mejor coinciden con lo que buscás:`,
    recommendations,
  };
}

module.exports = {
  DISCLAIMER,
  DEFAULT_OPENAI_TIMEOUT_MS,
  MAX_UPCOMING_CLASSES_PER_INSTRUCTOR,
  MAX_CATALOG_CLASSES,
  NO_INSTRUCTOR_RESULTS_MESSAGE,
  NO_RESULTS_MESSAGE,
  RecommendationProviderError,
  buildCatalogContext,
  buildInstructorCatalogContext,
  getAvailableFutureClasses,
  getAvailableFutureInstructors,
  getOpenAIClient,
  getOpenAITimeoutMs,
  getRecommendations,
  parseProviderRecommendations,
};
