const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const durationLabel = (plan) => `${plan.duration_value || 1} ${plan.duration_unit === "months" ? "mes" : plan.duration_unit || "mes"}${Number(plan.duration_value || 1) === 1 ? "" : "es"}`;
const premiumLabel = (plan) => {
  if (!plan.includes_premium) return "Clases premium no incluidas";
  if (plan.premium_monthly_limit === null || plan.premium_monthly_limit === undefined) return "Clases premium sin límite";
  return `${plan.premium_monthly_limit} clases premium por mes`;
};

// Catálogo visual: comunica beneficios sin duplicar una matriz difícil de leer.
export default function PlanComparison({ plans, currentPlanId = null }) {
  const visiblePlans = plans.filter((plan) => plan.status !== "inactive");
  if (!visiblePlans.length) return null;

  return (
    <section style={styles.wrapper} aria-label="Planes disponibles">
      <div style={styles.headingRow}>
        <div>
          <p style={styles.eyebrow}>Membresías</p>
          <h3 style={styles.title}>Elegí cómo querés entrenar</h3>
        </div>
        <p style={styles.subtitle}>Cada plan incluye acceso a las clases estándar.</p>
      </div>
      <div style={styles.grid}>
        {visiblePlans.map((plan) => {
          const isPlus = plan.plan_type.toLowerCase() === "plus";
          const isTrial = Boolean(plan.is_trial);
          return (
            <article key={plan.plan_id} style={{ ...styles.card, ...(isPlus ? styles.plusCard : {}), ...(isTrial ? styles.trialCard : {}) }}>
              <p style={styles.frequency}>{isTrial ? "PRUEBA" : durationLabel(plan).toUpperCase()}</p>
              <h4 style={styles.name}>{plan.plan_type}</h4>
              <p style={styles.price}>{money.format(plan.cost)}{!isTrial && <span style={styles.month}> /mes</span>}</p>
              {Number(currentPlanId) === Number(plan.plan_id) && <span style={styles.current}>Tu plan actual</span>}
              <div style={styles.divider} />
              <ul style={styles.features}>
                <li>✓ {plan.class_limit == null ? "Reservas futuras sin límite" : `Hasta ${plan.class_limit} reservas futuras`}</li>
                <li>✓ Clases estándar incluidas</li>
                <li style={!plan.includes_premium ? styles.mutedFeature : undefined}>{plan.includes_premium ? "✓" : "—"} {premiumLabel(plan)}</li>
              </ul>
              {plan.benefits && <p style={styles.benefits}>{plan.benefits}</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

const styles = {
  wrapper: { margin: "1.5rem 0" },
  headingRow: { display: "flex", justifyContent: "space-between", alignItems: "end", gap: "1rem", flexWrap: "wrap", marginBottom: "0.9rem" },
  eyebrow: { margin: 0, color: "#ea580c", fontWeight: 800, fontSize: "0.76rem", letterSpacing: "0.09em" },
  title: { margin: "0.2rem 0 0", color: "#0f172a", fontSize: "1.5rem" },
  subtitle: { margin: 0, color: "#64748b" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" },
  card: { background: "#172033", color: "#f8fafc", borderRadius: "16px", padding: "1.4rem", minHeight: "310px", boxShadow: "0 12px 26px rgba(15,23,42,0.16)", display: "flex", flexDirection: "column" },
  plusCard: { background: "linear-gradient(145deg, #0f766e, #164e63)", transform: "translateY(-4px)", boxShadow: "0 16px 30px rgba(13,148,136,0.28)" },
  trialCard: { background: "#f8fafc", color: "#0f172a", border: "1px dashed #94a3b8", boxShadow: "none" },
  frequency: { margin: 0, color: "#cbd5e1", fontSize: "0.78rem", fontWeight: 800, letterSpacing: "0.12em" },
  name: { margin: "0.65rem 0 0", fontSize: "1.65rem" },
  price: { margin: "0.75rem 0", fontSize: "2rem", fontWeight: 800 },
  month: { fontSize: "1rem", fontWeight: 500 },
  current: { alignSelf: "flex-start", padding: "0.25rem 0.55rem", borderRadius: "999px", background: "#dcfce7", color: "#166534", fontSize: "0.75rem", fontWeight: 800 },
  divider: { height: "1px", background: "rgba(255,255,255,0.34)", margin: "0.75rem 0" },
  features: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "0.65rem", lineHeight: 1.35 },
  mutedFeature: { color: "#94a3b8" },
  benefits: { margin: "auto 0 0", paddingTop: "1rem", color: "#cbd5e1", fontSize: "0.86rem", lineHeight: 1.45 },
};
