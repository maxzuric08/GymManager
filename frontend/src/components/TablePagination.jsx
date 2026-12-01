import { useEffect, useMemo, useState } from "react";

export function useTablePagination(items, pageSize = 6, resetKey) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const pageItems = useMemo(() => (
    items.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  ), [items, currentPage, pageSize]);

  return { currentPage, pageCount, pageItems, setPage, total: items.length, pageSize };
}

export default function TablePagination({ pagination, itemLabel = "registros" }) {
  const { currentPage, pageCount, setPage, total, pageSize } = pagination;
  if (total === 0) return null;

  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(currentPage * pageSize, total);
  return (
    <nav style={styles.wrapper} aria-label={`Paginación de ${itemLabel}`}>
      <span style={styles.summary}>{first}-{last} de {total} {itemLabel}</span>
      <div style={styles.actions}>
        <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} style={{ ...styles.button, ...(currentPage === 1 ? styles.disabledButton : {}) }}>Anterior</button>
        <span style={styles.page}>Página {currentPage} de {pageCount}</span>
        <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount} style={{ ...styles.button, ...(currentPage === pageCount ? styles.disabledButton : {}) }}>Siguiente</button>
      </div>
    </nav>
  );
}

const styles = {
  wrapper: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", padding: "12px 0 0", color: "#526886", fontSize: "0.88rem" },
  actions: { display: "flex", alignItems: "center", gap: "8px" },
  summary: { whiteSpace: "nowrap" },
  button: { border: "1px solid #bfdbfe", borderRadius: "8px", background: "white", color: "#1d4ed8", fontWeight: 700, padding: "7px 10px", cursor: "pointer" },
  disabledButton: { opacity: 0.5, cursor: "not-allowed" },
  page: { color: "#475569", fontWeight: 600 },
};
