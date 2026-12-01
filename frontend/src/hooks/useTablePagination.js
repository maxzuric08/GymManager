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
