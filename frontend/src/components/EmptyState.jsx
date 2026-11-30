// Estado vacío reutilizable: explica qué falta y, si corresponde, ofrece el siguiente paso.
export default function EmptyState({ icon, title, description, actionLabel, onAction, compact = false, inTable = false }) {
  const box = (
    <div style={{ ...styles.box, ...(compact || inTable ? styles.compact : {}) }} role="status">
      {icon && <span style={styles.icon} aria-hidden="true">{icon}</span>}
      <strong style={styles.title}>{title}</strong>
      {description && <p style={styles.description}>{description}</p>}
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} style={styles.action}>{actionLabel}</button>
      )}
    </div>
  );

  // Dentro de una tabla ancha con scroll horizontal, queda fijo a la izquierda y visible.
  return inTable ? <div style={styles.sticky}>{box}</div> : box;
}

const styles = {
  sticky: { position: "sticky", left: 0, width: "min(100%, calc(100vw - 56px))", boxSizing: "border-box" },
  box: {
    display: "flex", flexDirection: "column", alignItems: "center", gap: "6px",
    textAlign: "center", padding: "28px 20px", boxSizing: "border-box", width: "100%",
    background: "#f8fafc", border: "1px dashed #cbd5e1", borderRadius: "12px", color: "#475569",
  },
  compact: { padding: "18px 14px", border: "none", background: "transparent" },
  icon: { fontSize: "1.8rem", lineHeight: 1 },
  title: { color: "#0f172a", fontSize: "1.05rem" },
  description: { margin: 0, maxWidth: "440px", lineHeight: 1.5, fontSize: "0.95rem" },
  action: {
    marginTop: "10px", minHeight: "40px", padding: "0 18px", border: 0, borderRadius: "8px",
    background: "#2563eb", color: "white", fontWeight: 700, cursor: "pointer",
  },
};
