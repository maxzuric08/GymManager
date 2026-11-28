import { useSyncExternalStore } from "react";

// Los estilos del proyecto son inline (sin media queries), así que el layout
// responsive se resuelve con este hook.
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

export const useIsMobile = () => useMediaQuery("(max-width: 768px)");
