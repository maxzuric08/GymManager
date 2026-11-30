// Resumen del socio: estado de su membresía, próxima clase, apto médico y el próximo paso.
// Es solo de lectura: no aplica ni modifica reglas de planes.
const CERTIFICATE_LABELS = {
  approved: "Aprobado",
  pending: "En revisión",
  rejected: "Rechazado",
};

const dateOnly = (value) => String(value || "").slice(0, 10);

const formatLongDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
};

const formatShortDate = (value) => {
  const date = dateOnly(value);
  if (!date) return "";
  return new Date(`${date}T12:00:00`).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });
};

const daysUntil = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Math.ceil((date - new Date()) / 86400000);
};

function getNextStep({ hasPlan, expiresInDays, certificate, hasBookings }) {
  if (!hasPlan) {
    return { text: "Elegí un plan para empezar a reservar clases.", action: "Ver planes", target: "membership" };
  }
  if (expiresInDays !== null && expiresInDays < 0) {
    return { text: "Tu membresía venció. Renovála para volver a reservar.", action: "Renovar plan", target: "membership" };
  }
  if (!certificate) {
    return { text: "Subí tu apto médico para poder reservar.", action: "Subir apto médico", target: "medical-certificate" };
  }
  if (certificate.status === "rejected") {
    return { text: "Tu apto médico fue rechazado. Enviá uno nuevo.", action: "Enviar nuevo apto", target: "medical-certificate" };
  }
  if (certificate.status === "pending") {
    return { text: "Tu apto médico está en revisión. Te avisamos cuando se apruebe.", action: "Ver estado", target: "medical-certificate" };
  }
  if (expiresInDays !== null && expiresInDays <= 5) {
    return { text: `Tu membresía vence ${expiresInDays === 0 ? "hoy" : `en ${expiresInDays} día${expiresInDays === 1 ? "" : "s"}`}. Podés renovarla ahora.`, action: "Renovar plan", target: "membership" };
  }
  if (!hasBookings) {
    return { text: "Todo listo. Reservá tu primera clase de la cartelera.", action: "Ver cartelera", target: "schedule" };
  }
  return null;
}

export default function MemberSummary({ membership, currentUser, plans, bookings, certificate, onNavigate }) {
  const planId = membership?.plan_id ?? currentUser?.plan_id;
  const expiration = membership?.plan_expiration_date ?? currentUser?.plan_expiration_date;
  const hasPlan = Boolean(planId) && (!expiration || new Date(expiration) > new Date());
  const planName = membership?.plan_type
    || plans.find((plan) => Number(plan.plan_id) === Number(planId))?.plan_type
    || (hasPlan ? "Plan activo" : null);
  const benefits = plans.find((plan) => Number(plan.plan_id) === Number(planId))?.benefits;
  const expiresInDays = hasPlan ? daysUntil(expiration) : null;
  const nextBooking = bookings[0];
  const step = getNextStep({ hasPlan, expiresInDays, certificate, hasBookings: bookings.length > 0 });

  let membershipDetail = "Todavía no tenés un plan activo.";
  if (hasPlan && expiration) {
    membershipDetail = expiresInDays !== null && expiresInDays < 0
      ? `Venció el ${formatLongDate(expiration)}`
      : `Vence el ${formatLongDate(expiration)}${expiresInDays !== null ? ` · ${expiresInDays === 0 ? "hoy" : `en ${expiresInDays} día${expiresInDays === 1 ? "" : "s"}`}` : ""}`;
  }

  return (
    <section style={styles.wrapper} aria-label="Resumen de tu cuenta">
      {step && (
        <div style={styles.nextStep}>
          <span style={styles.nextStepText}><strong>Próximo paso:</strong> {step.text}</span>
          <button type="button" onClick={() => onNavigate(step.target)} style={styles.nextStepButton}>{step.action}</button>
        </div>
      )}
      <div style={styles.tiles}>
        <div style={styles.tile}>
          <span style={styles.label}>Mi membresía</span>
          <strong style={styles.value}>{planName || "Sin membresía"}</strong>
          <span style={styles.detail}>{membershipDetail}</span>
          {benefits && <span style={styles.benefits}>{benefits}</span>}
        </div>

        <div style={styles.tile}>
          <span style={styles.label}>Próxima clase</span>
          <strong style={styles.value}>{nextBooking ? nextBooking.class_name : "Sin reservas"}</strong>
          <span style={styles.detail}>
            {nextBooking
              ? `${formatShortDate(nextBooking.class_date)} · ${String(nextBooking.start_time).slice(0, 5)} hs`
              : "Reservá un lugar desde la cartelera."}
          </span>
        </div>

        <div style={styles.tile}>
          <span style={styles.label}>Apto médico</span>
          <strong style={styles.value}>{certificate ? (CERTIFICATE_LABELS[certificate.status] || certificate.status) : "Sin cargar"}</strong>
          <span style={styles.detail}>
            {certificate ? "Necesitás tenerlo aprobado para reservar." : "Es obligatorio para reservar clases."}
          </span>
        </div>
      </div>

    </section>
  );
}

const styles = {
  wrapper: { display: "flex", flexDirection: "column", gap: "12px", marginBottom: "1.75rem" },
  tiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" },
  tile: { display: "flex", flexDirection: "column", gap: "4px", background: "white", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "14px 16px", boxShadow: "0 2px 8px rgba(15,23,42,0.04)" },
  label: { color: "#64748b", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.03em" },
  value: { color: "#0f172a", fontSize: "1.15rem" },
  detail: { color: "#475569", fontSize: "0.9rem", lineHeight: 1.4 },
  benefits: { color: "#0f766e", fontSize: "0.85rem", lineHeight: 1.4, marginTop: "2px" },
  nextStep: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "12px", padding: "12px 16px" },
  nextStepText: { color: "#1e3a8a", lineHeight: 1.4, flex: "1 1 260px" },
  nextStepButton: { minHeight: "40px", padding: "0 18px", border: 0, borderRadius: "8px", background: "#2563eb", color: "white", fontWeight: 700, cursor: "pointer" },
};
