import { useCallback, useEffect, useState } from "react";
import Modal from "../Modal";
import EmptyState from "../EmptyState";
import TablePagination from "../TablePagination";
import { useTablePagination } from "../../hooks/useTablePagination";
import { createCheckoutRequest, getMyPaymentsRequest } from "../../services/api";

const money = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" });
const PAYMENT_STATUS_LABELS = {
  approved: "Aprobado",
  pending: "Pendiente",
  rejected: "Rechazado",
  cancelled: "Cancelado",
  error: "Error",
};

const formatDate = (value) => {
  if (!value) return "Sin fecha informada";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Sin fecha informada" : date.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires", dateStyle: "medium", timeStyle: "short",
  });
};

const describeLimit = (classLimit) => {
  if (classLimit === null || classLimit === undefined) return "Sin límite de reservas";
  const n = Number(classLimit);
  return `Hasta ${n} reserva${n === 1 ? "" : "s"} futura${n === 1 ? "" : "s"} activa${n === 1 ? "" : "s"} a la vez`;
};

const describePremiumLimit = (plan) => {
  if (!plan?.includes_premium) return "Solo clases estándar";
  if (plan.premium_monthly_limit === null || plan.premium_monthly_limit === undefined) return "Clases premium sin límite mensual";
  return `Hasta ${plan.premium_monthly_limit} clase${Number(plan.premium_monthly_limit) === 1 ? "" : "s"} premium por mes`;
};

const daysUntilExpiry = (expirationDate) => {
  if (!expirationDate) return null;
  const expiry = new Date(expirationDate);
  return Math.ceil((expiry - new Date()) / (1000 * 60 * 60 * 24));
};

export default function MembershipPanel({ plans, currentUser, onMembershipUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [confirmPlan, setConfirmPlan] = useState(null);
  const [tooEarlyModal, setTooEarlyModal] = useState(false);

  const loadPayments = useCallback(async () => {
    try {
      const result = await getMyPaymentsRequest();
      setData(result);
      setError("");
      if (result.membership) onMembershipUpdated?.(result.membership);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onMembershipUpdated]);

  useEffect(() => { loadPayments(); }, [loadPayments]);

  const hasPendingPayment = data?.payments?.some(
    (payment) => payment.payment_status === "pending"
  );
  const paymentsPagination = useTablePagination(data?.payments || []);

  useEffect(() => {
    if (!hasPendingPayment) return undefined;
    const intervalId = setInterval(loadPayments, 5000);
    return () => clearInterval(intervalId);
  }, [hasPendingPayment, loadPayments]);

  const payPlan = async (plan) => {
    setConfirmPlan(null);
    setWorking(true);
    setError("");
    const checkoutWindow = window.open("about:blank", "_blank");
    if (checkoutWindow) {
      checkoutWindow.document.write("Abriendo MercadoPago...");
      checkoutWindow.document.close();
    }
    try {
      const result = await createCheckoutRequest(plan.plan_id);
      if (!result.checkoutUrl) throw new Error("Mercado Pago no devolvio el enlace de pago");
      if (checkoutWindow) {
        checkoutWindow.location.assign(result.checkoutUrl);
        checkoutWindow.focus();
      } else {
        window.location.assign(result.checkoutUrl);
      }
      await loadPayments();
      setWorking(false);
    } catch (err) {
      if (checkoutWindow) checkoutWindow.close();
      setError(err.message);
      setWorking(false);
    }
  };

  if (loading) return <p style={styles.muted} role="status">Cargando membresía...</p>;

  const membership = data?.membership;
  const days = daysUntilExpiry(membership?.plan_expiration_date);
  const hasActivePlan = !!membership?.plan_id && new Date(membership.plan_expiration_date) > new Date();
  const canRenew = !hasActivePlan || (days !== null && days <= 5);
  const visiblePlans = plans
    .filter((plan) => !plan.is_trial)
    .sort((a, b) => Number(a.cost) - Number(b.cost));

  const handlePlanClick = (plan) => {
    if (!canRenew) {
      setTooEarlyModal(true);
      return;
    }
    setConfirmPlan(plan);
  };

  return (
    <div>
      {error && (
        <Modal
          isOpen={Boolean(error)}
          title="Error"
          message={error}
          type="error"
          confirmText="Aceptar"
          onConfirm={() => setError("")}
        />
      )}

      <section style={styles.summary}>
        <div>
          <p style={styles.eyebrow}>Plan actual</p>
          <h2 style={styles.heading}>{membership?.plan_type || "Sin membresía activa"}</h2>
          {hasActivePlan && <p style={styles.muted}>Vigencia: {formatDate(membership?.plan_expiration_date)}</p>}
          {hasActivePlan && <p style={styles.muted}>{describeLimit(membership.class_limit)}</p>}
          {hasActivePlan && membership?.includes_premium && <p style={styles.muted}>{describePremiumLimit(membership)}</p>}
          {hasActivePlan && days !== null && days <= 5 && days >= 0 && (
            <p style={styles.expiryWarning}>⚠ Vence en {days === 0 ? "hoy" : `${days} día${days === 1 ? "" : "s"}`} — podés renovar ahora</p>
          )}
        </div>
        <p style={styles.notice}>
          {hasActivePlan
            ? "Los planes se pagan una vez. Cuando venza, podés renovarlo manualmente."
            : "Todavía no tenés un plan. Elegí uno de abajo y pagalo con Mercado Pago: la membresía se activa apenas se confirma el pago."}
        </p>
      </section>

      {hasPendingPayment && (
        <p style={styles.pendingNotice}>
          Pago pendiente de confirmacion. Si ya pagaste, estamos verificandolo automaticamente.
        </p>
      )}

      <h2 style={styles.sectionTitle}>Planes disponibles</h2>
      <div style={styles.grid}>
        {visiblePlans.length === 0 && (
          <EmptyState
            icon="🏷️"
            title="No hay planes disponibles por ahora"
            description="El gimnasio todavía no publicó planes. Volvé a revisar más tarde o consultá en recepción."
          />
        )}
        {visiblePlans.map((plan) => {
          const isCurrent = Number(membership?.plan_id || currentUser.plan_id) === Number(plan.plan_id);
          const isRecommended = plan.plan_type.trim().toLowerCase() === "plus";
          return (
            <article
              key={plan.plan_id}
              style={{ ...styles.card, ...(canRenew ? {} : styles.cardBlurred) }}
              onClick={!canRenew ? () => setTooEarlyModal(true) : undefined}
            >
              <div style={styles.planHeader}>
                <h3 style={styles.planTitle}>{plan.plan_type}</h3>
                {isRecommended && <span style={styles.recommended}>RECOMENDADO</span>}
              </div>
              <p style={styles.price}>{money.format(plan.cost)}</p>
              <p style={styles.muted}>{plan.duration || `${plan.duration_value} ${plan.duration_unit}`}</p>
              <p style={styles.limit}>{describeLimit(plan.class_limit)}</p>
              <p style={plan.includes_premium ? styles.premiumIncluded : styles.premiumExcluded}>
                {plan.includes_premium ? `✓ ${describePremiumLimit(plan)}` : "Solo clases estándar"}
              </p>
              <p>{plan.benefits}</p>
              <button
                type="button"
                disabled={working || !canRenew}
                onClick={(e) => { e.stopPropagation(); handlePlanClick(plan); }}
                style={{ ...styles.primaryButton, opacity: (working || !canRenew) ? 0.55 : 1, cursor: !canRenew ? "not-allowed" : "pointer" }}
              >
                {isCurrent ? "Renovar plan" : "Pagar plan"}
              </button>
            </article>
          );
        })}
      </div>

      {data?.payments?.length > 0 && (
        <section style={styles.payments}>
          <h2 style={styles.sectionTitle}>Historial de pagos</h2>
          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead><tr><th style={styles.cell}>Fecha</th><th style={styles.cell}>Plan</th><th style={styles.cell}>Monto</th><th style={styles.cell}>Estado</th></tr></thead>
              <tbody>{paymentsPagination.pageItems.map((payment) => (
                <tr key={payment.payment_id}>
                  <td style={styles.cell}>{formatDate(payment.payment_date)}</td>
                  <td style={styles.cell}>{payment.plan_type || "-"}</td>
                  <td style={styles.cell}>{money.format(payment.amount)}</td>
                  <td style={styles.cell}>{PAYMENT_STATUS_LABELS[payment.payment_status] || payment.payment_status}</td>
                </tr>
              ))}</tbody>
            </table>
            <TablePagination pagination={paymentsPagination} itemLabel="pagos" />
          </div>
        </section>
      )}

      {confirmPlan && (
        <div style={styles.overlay}>
          <div style={styles.confirmModal}>
            <h3 style={styles.confirmTitle}>Confirmar pago</h3>
            <p style={styles.confirmText}>
              Vas a pagar <strong>{money.format(confirmPlan.cost)}</strong> por el plan <strong>{confirmPlan.plan_type}</strong>. Serás redirigido a MercadoPago.
            </p>
            <div style={styles.confirmActions}>
              <button onClick={() => setConfirmPlan(null)} style={styles.cancelBtn}>Cancelar</button>
              <button onClick={() => payPlan(confirmPlan)} style={styles.primaryButton2}>Continuar al pago</button>
            </div>
          </div>
        </div>
      )}

      {tooEarlyModal && (
        <div style={styles.overlay}>
          <div style={styles.confirmModal}>
            <h3 style={styles.confirmTitle}>Plan activo</h3>
            <p style={styles.confirmText}>
              Todavía tenés un plan activo. Podrás renovarlo o cambiarlo <strong>5 días antes del vencimiento</strong>, el <strong>{formatDate(membership?.plan_expiration_date ? new Date(new Date(membership.plan_expiration_date).getTime() - 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : null)}</strong>.
            </p>
            <div style={styles.confirmActions}>
              <button onClick={() => setTooEarlyModal(false)} style={styles.primaryButton2}>Entendido</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  summary: { display: "flex", justifyContent: "space-between", gap: "1.5rem", flexWrap: "wrap", background: "white", padding: "1.5rem", border: "1px solid #e2e8f0", borderRadius: "8px" },
  eyebrow: { margin: 0, color: "#64748b", fontSize: "0.82rem", fontWeight: 700, textTransform: "uppercase" },
  heading: { margin: "0.35rem 0", color: "#0f172a" },
  muted: { color: "#64748b" },
  premiumIncluded: { margin: "4px 0", fontWeight: 600, color: "#92400e", fontSize: "0.9rem" },
  premiumExcluded: { margin: "4px 0", color: "#64748b", fontSize: "0.9rem" },
  limit: { margin: "4px 0", fontWeight: 600, color: "#0f766e", fontSize: "0.9rem" },
  expiryWarning: { margin: "8px 0 0", color: "#92400e", background: "#fef3c7", padding: "6px 10px", borderRadius: "6px", fontSize: "0.88rem", fontWeight: 600 },
  notice: { maxWidth: "420px", margin: 0, color: "#475569" },
  pendingNotice: { margin: "1rem 0 0", padding: "10px 12px", borderRadius: "6px", background: "#eff6ff", color: "#1d4ed8", fontWeight: 600 },
  sectionTitle: { marginTop: "2rem", color: "#0f172a" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "1rem" },
  card: { background: "white", padding: "1.25rem", border: "1px solid #e2e8f0", borderRadius: "8px", position: "relative", overflow: "hidden" },
  planHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" },
  cardBlurred: { cursor: "pointer", opacity: 0.5, backgroundColor: "#f1f5f9" },
  planTitle: { margin: 0 },
  recommended: { padding: "0.25rem 0.5rem", borderRadius: "999px", background: "#fbbf24", color: "#78350f", fontSize: "0.67rem", fontWeight: 900, letterSpacing: "0.06em" },
  price: { fontSize: "1.45rem", fontWeight: 800, color: "#0f172a" },
  primaryButton: { width: "100%", minHeight: "44px", marginTop: "1rem", border: 0, borderRadius: "6px", background: "#f97316", color: "white", fontWeight: 700 },
  payments: { marginTop: "2rem" },
  tableWrap: { overflowX: "auto", background: "white", border: "1px solid #e2e8f0", borderRadius: "8px" },
  table: { width: "100%", borderCollapse: "collapse" },
  cell: { padding: "10px", borderBottom: "1px solid #e2e8f0", textAlign: "left" },
  error: { padding: "10px", background: "#fee2e2", color: "#b91c1c", borderRadius: "6px" },
  overlay: { position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", display: "grid", placeItems: "center", zIndex: 1000 },
  confirmModal: { background: "white", borderRadius: "12px", padding: "28px", maxWidth: "400px", width: "90%", boxShadow: "0 24px 60px rgba(15,23,42,0.2)" },
  confirmTitle: { margin: "0 0 12px", color: "#0f172a" },
  confirmText: { color: "#475569", lineHeight: 1.5, margin: "0 0 20px" },
  confirmActions: { display: "flex", gap: "10px", justifyContent: "flex-end" },
  cancelBtn: { padding: "10px 16px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "white", cursor: "pointer", fontWeight: 600 },
  primaryButton2: { padding: "10px 16px", border: 0, borderRadius: "8px", background: "#f97316", color: "white", fontWeight: 700, cursor: "pointer" },
};
