import { useState } from "react";
import { useIsMobile } from "../../utils/useMediaQuery";

export default function AdminSidebar({
  activeSection,
  setActiveSection,
  handleLogout,
}) {
  const isMobile = useIsMobile();
  const [menuOpen, setMenuOpen] = useState(false);

  const items = [
    { key: "dashboard", label: "Dashboard", icon: "🏠" },
    { key: "users", label: "Usuarios", icon: "👥" },
    { key: "instructors", label: "Instructores", icon: "🏋️" },
    { key: "plans", label: "Planes", icon: "💳" },
    { key: "classes", label: "Clases", icon: "📅" },
    { key: "medical-certificates", label: "Aptos Médicos", icon: "📄" },
    { key: "attendance", label: "Asistencias", icon: "✓" },
    { key: "payments", label: "Pagos", icon: "$" },
    { key: "notifications", label: "Notificaciones", icon: "🔔" },
  ];

  const selectSection = (key) => {
    setActiveSection(key);
    setMenuOpen(false);
  };

  if (isMobile) {
    const current = items.find((item) => item.key === activeSection) || items[0];
    return (
      <aside style={styles.mobileBar}>
        <div style={styles.mobileHeader}>
          <img src="/logo.png" alt="GymManager" style={styles.mobileLogo} />
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            style={styles.menuToggle}
            aria-expanded={menuOpen}
            aria-controls="admin-menu"
          >
            <span aria-hidden="true">{menuOpen ? "✕" : "☰"}</span> {menuOpen ? "Cerrar" : current.label}
          </button>
        </div>

        {menuOpen && (
          <div id="admin-menu" style={styles.mobileMenu}>
            {items.map((item) => (
              <button
                key={item.key}
                onClick={() => selectSection(item.key)}
                style={activeSection === item.key ? styles.activeBtn : styles.menuBtn}
              >
                <span style={styles.icon}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
            <button onClick={handleLogout} style={styles.logoutBtn}>
              <span style={styles.icon}>↩</span>
              <span>Cerrar sesión</span>
            </button>
          </div>
        )}
      </aside>
    );
  }

  return (
    <aside style={styles.sidebar}>
      <div>
        <div style={styles.brand}>
          <img src="/logo.png" alt="GymManager" style={styles.logo} />
        </div>

        <div style={styles.menu}>
          {items.map((item) => (
            <button
              key={item.key}
              onClick={() => setActiveSection(item.key)}
              style={
                activeSection === item.key ? styles.activeBtn : styles.menuBtn
              }
            >
              <span style={styles.icon}>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <button onClick={handleLogout} style={styles.logoutBtn}>
        <span style={styles.icon}>↩</span>
        <span>Cerrar sesión</span>
      </button>
    </aside>
  );
}

const styles = {
  mobileBar: {
    background: "linear-gradient(135deg, #0f60ff 0%, #0a4fd4 60%, #0d9488 100%)",
    color: "white",
    padding: "10px 14px",
    position: "sticky",
    top: 0,
    zIndex: 50,
    boxShadow: "0 6px 20px rgba(15, 96, 255, 0.25)",
  },
  mobileHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" },
  mobileLogo: { height: "34px", maxWidth: "55%", objectFit: "contain", background: "white", borderRadius: "8px", padding: "2px 8px" },
  menuToggle: {
    minHeight: "40px", padding: "0 14px", border: "1px solid rgba(255,255,255,0.5)", borderRadius: "10px",
    background: "rgba(255,255,255,0.15)", color: "white", fontWeight: 700, cursor: "pointer", fontSize: "0.95rem",
  },
  mobileMenu: { display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px", paddingBottom: "6px" },
  sidebar: {
    width: "260px",
    padding: "20px 16px",
    background: "linear-gradient(180deg, #0f60ff 0%, #0a4fd4 45%, #0d9488 100%)",
    color: "white",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxShadow: "8px 0 30px rgba(15, 96, 255, 0.18)",
    minHeight: "100vh",
  },
  brand: {
    padding: "10px 6px 20px 6px",
    marginBottom: "18px",
  },
  logo: {
    width: "250px",
    display: "block",
  },
  menu: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  },
  menuBtn: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    width: "100%",
    padding: "14px 16px",
    border: "none",
    borderRadius: "14px",
    background: "transparent",
    color: "white",
    cursor: "pointer",
    fontSize: "0.98rem",
    textAlign: "left",
  },
  activeBtn: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    width: "100%",
    padding: "14px 16px",
    border: "none",
    borderRadius: "14px",
    background: "rgba(255,255,255,0.18)",
    color: "white",
    cursor: "pointer",
    fontSize: "0.98rem",
    textAlign: "left",
    fontWeight: 700,
    boxShadow: "0 10px 20px rgba(0,0,0,0.08)",
  },
  icon: {
    width: "20px",
    textAlign: "center",
  },
  logoutBtn: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    width: "100%",
    padding: "14px 16px",
    border: "none",
    borderRadius: "14px",
    background: "rgba(220,53,69,0.95)",
    color: "white",
    cursor: "pointer",
    fontSize: "0.98rem",
    fontWeight: 700,
  },
};
