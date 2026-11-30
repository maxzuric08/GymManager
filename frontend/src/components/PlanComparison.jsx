const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const UNIT_LABELS = { minutes: "minuto(s)", days: "día(s)", weeks: "semana(s)", months: "mes(es)" };

const limitLabel = (classLimit) => (
  classLimit === null || classLimit === undefined
    ? "Sin límite"
    : `${classLimit} a la vez`
);

// Matriz de beneficios: cada columna es un plan y cada fila una regla que el
// backend aplica al reservar. Se usa en administración y en el panel del socio.
export default function PlanComparison({ plans, currentPlanId = null }) {
  const visiblePlans = plans.filter((plan) => plan.status !== "inactive" && !plan.is_trial);
  if (visiblePlans.length === 0) return null;

  const rows = [
    ["Precio", (plan) => money.format(plan.cost)],
    ["Duración", (plan) => `${plan.duration_value} ${UNIT_LABELS[plan.duration_unit] || plan.duration_unit}`],
    ["Reservas futuras activas", (plan) => limitLabel(plan.class_limit)],
    ["Clases estándar", () => "✓ Incluidas"],
    ["Clases premium", (plan) => (plan.includes_premium ? "✓ Incluidas" : "— No incluidas")],
  ];

  return (
    <section style={styles.wrapper} aria-label="Comparación de planes">
      <h3 style={styles.title}>Qué incluye cada plan</h3>
      <div style={styles.scroll}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.headCell} scope="col">Beneficio</th>
              {visiblePlans.map((plan) => (
                <th key={plan.plan_id} style={styles.headCell} scope="col">
                  {plan.plan_type}
                  {Number(currentPlanId) === Number(plan.plan_id) && <span style={styles.current}>Tu plan</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, render]) => (
              <tr key={label}>
                <th style={styles.rowHead} scope="row">{label}</th>
                {visiblePlans.map((plan) => {
                  const value = render(plan);
                  const missing = value.startsWith("—");
                  return <td key={plan.plan_id} style={{ ...styles.cell, color: missing ? "#94a3b8" : "#0f172a" }}>{value}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={styles.note}>Las clases premium se marcan con una insignia en la cartelera. Si tu plan no las incluye, no podés reservarlas.</p>
    </section>
  );
}

const styles = {
  wrapper: { marginTop: "1.5rem" },
  title: { margin: "0 0 0.75rem", color: "#0f172a" },
  scroll: { overflowX: "auto", background: "white", border: "1px solid #e2e8f0", borderRadius: "8px" },
  table: { width: "100%", borderCollapse: "collapse", minWidth: "420px" },
  headCell: { padding: "10px", textAlign: "left", borderBottom: "2px solid #e2e8f0", color: "#0f172a", background: "#f8fafc" },
  rowHead: { padding: "10px", textAlign: "left", borderBottom: "1px solid #e2e8f0", color: "#475569", fontWeight: 600 },
  cell: { padding: "10px", borderBottom: "1px solid #e2e8f0" },
  current: { display: "inline-block", marginLeft: "8px", padding: "2px 8px", borderRadius: "999px", background: "#dcfce7", color: "#166534", fontSize: "0.72rem", fontWeight: 700 },
  note: { margin: "0.5rem 0 0", color: "#64748b", fontSize: "0.85rem" },
};
