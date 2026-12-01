const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const LEGACY_OR_TRIAL_NAMES = new Set(["demo mensual", "mensual", "día de prueba"]);

const premiumLabel = (plan) => {
  if (!plan.includes_premium) return "Clases premium no incluidas";
  if (plan.premium_monthly_limit == null) return "Clases premium sin límite";
  return `${plan.premium_monthly_limit} clases premium por mes`;
};

const cardStyle = (plan) => {
  const name = plan.plan_type.toLowerCase();
  if (name === "plus") return styles.plusCard;
  if (name === "premium") return styles.premiumCard;
  return styles.basicCard;
};

// Catálogo operativo: en administración cada tarjeta abre directamente la edición.
export default function PlanComparison({ plans, onSelect, currentPlanId = null }) {
  const visiblePlans = plans
    .filter((plan) => (
      plan.status === "active"
      && !plan.is_trial
      && !LEGACY_OR_TRIAL_NAMES.has(plan.plan_type.trim().toLowerCase())
    ))
    .sort((a, b) => Number(a.cost) - Number(b.cost));
  if (!visiblePlans.length) return null;

  const selectPlan = (plan) => onSelect?.(plan);

  return (
    <section style={styles.wrapper} aria-label="Planes de membresía">
      <div style={styles.headingRow}>
        <div>
          <p style={styles.eyebrow}>Membresías</p>
          <h3 style={styles.title}>Planes disponibles</h3>
        </div>
        <p style={styles.subtitle}>Tocá una tarjeta para editar sus condiciones.</p>
      </div>
      <div style={styles.grid}>
        {visiblePlans.map((plan) => {
          const featured = ["plus", "premium"].includes(plan.plan_type.toLowerCase());
          return (
            <article
              key={plan.plan_id}
              role={onSelect ? "button" : undefined}
              tabIndex={onSelect ? 0 : undefined}
              onClick={() => selectPlan(plan)}
              onKeyDown={(event) => {
                if (onSelect && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  selectPlan(plan);
                }
              }}
              style={{ ...styles.card, ...cardStyle(plan), ...(onSelect ? styles.clickable : {}) }}
            >
              <div style={styles.cardTop}>
                <p style={styles.frequency}>MENSUAL</p>
                {plan.plan_type.toLowerCase() === "plus" && <span style={styles.recommended}>RECOMENDADO</span>}
              </div>
              <h4 style={styles.name}>{plan.plan_type}</h4>
              <p style={styles.price}>{money.format(plan.cost)}<span style={styles.month}> /mes</span></p>
              {Number(currentPlanId) === Number(plan.plan_id) && <span style={styles.current}>Tu plan actual</span>}
              <div style={styles.divider} />
              <ul style={styles.features}>
                <li>✓ {plan.class_limit == null ? "Reservas futuras sin límite" : `Hasta ${plan.class_limit} reservas futuras`}</li>
                <li>✓ Clases estándar incluidas</li>
                <li style={!plan.includes_premium ? styles.mutedFeature : undefined}>{plan.includes_premium ? "✓" : "—"} {premiumLabel(plan)}</li>
              </ul>
              {plan.benefits && <p style={styles.benefits}>{plan.benefits}</p>}
              {onSelect && <span style={{ ...styles.editHint, ...(featured ? styles.editHintFeatured : {}) }}>Editar plan →</span>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

const styles = {
  wrapper: { margin: "1.5rem 0" },
  headingRow: { display: "flex", justifyContent: "space-between", alignItems: "end", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" },
  eyebrow: { margin: 0, color: "#f97316", fontWeight: 800, fontSize: "0.76rem", letterSpacing: "0.1em" },
  title: { margin: "0.2rem 0 0", color: "#0f172a", fontSize: "1.55rem" },
  subtitle: { margin: 0, color: "#526886" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(245px, 1fr))", gap: "1rem" },
  card: { borderRadius: "16px", padding: "1.35rem", minHeight: "315px", display: "flex", flexDirection: "column", border: "1px solid #bfdbfe", boxShadow: "0 10px 24px rgba(15, 77, 146, 0.12)", transition: "transform 160ms ease, box-shadow 160ms ease" },
  clickable: { cursor: "pointer" },
  basicCard: { background: "linear-gradient(145deg, #ffffff, #eff6ff)", color: "#0f2855" },
  plusCard: { background: "linear-gradient(145deg, #1678e5, #119aa2)", color: "#ffffff", border: "1px solid #1597c7", boxShadow: "0 14px 28px rgba(22, 120, 229, 0.28)" },
  premiumCard: { background: "linear-gradient(145deg, #1d4ed8, #1766b7)", color: "#ffffff", border: "1px solid #2563eb", boxShadow: "0 14px 28px rgba(29, 78, 216, 0.25)" },
  cardTop: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" },
  frequency: { margin: 0, color: "inherit", opacity: 0.74, fontSize: "0.76rem", fontWeight: 800, letterSpacing: "0.12em" },
  recommended: { padding: "0.25rem 0.5rem", borderRadius: "999px", background: "#fbbf24", color: "#78350f", fontSize: "0.67rem", fontWeight: 900, letterSpacing: "0.06em" },
  name: { margin: "0.75rem 0 0", fontSize: "1.7rem" },
  price: { margin: "0.75rem 0", fontSize: "2rem", fontWeight: 850 },
  month: { fontSize: "1rem", fontWeight: 600 },
  current: { alignSelf: "flex-start", padding: "0.25rem 0.55rem", borderRadius: "999px", background: "#dcfce7", color: "#166534", fontSize: "0.75rem", fontWeight: 800 },
  divider: { borderTop: "1px solid currentColor", opacity: 0.25, margin: "0.75rem 0" },
  features: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "0.65rem", lineHeight: 1.35, fontWeight: 600 },
  mutedFeature: { opacity: 0.64 },
  benefits: { margin: "auto 0 0", paddingTop: "1rem", fontSize: "0.86rem", lineHeight: 1.45, opacity: 0.85 },
  editHint: { marginTop: "1.1rem", color: "#1678e5", fontSize: "0.85rem", fontWeight: 800 },
  editHintFeatured: { color: "#ffffff" },
};
