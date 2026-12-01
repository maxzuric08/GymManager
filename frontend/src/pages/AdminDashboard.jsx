import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "../utils/useMediaQuery";
import AdminSidebar from "../components/admin/AdminSidebar";
import AdminOverviewPanel from "../components/admin/AdminOverviewPanel";
import UsersPanel from "../components/admin/UsersPanel";
import InstructorsPanel from "../components/admin/InstructorsPanel";
import PlansPanel from "../components/admin/PlansPanel";
import ClassesPanel from "../components/admin/ClassesPanel";
import MedicalCertificatesPanel from "../components/admin/MedicalCertificatesPanel";
import AttendancePanel from "../components/admin/AttendancePanel";
import PaymentsPanel from "../components/admin/PaymentsPanel";
import NotificationHistoryPanel from "../components/admin/NotificationHistoryPanel";


export default function AdminDashboard() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [activeSection, setActiveSection] = useState("dashboard");
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("role");
    navigate("/");
  };

  const renderPanel = () => {
    switch (activeSection) {
      case "users":
        return <UsersPanel />;
      case "instructors":
        return <InstructorsPanel />;
      case "plans":
        return <PlansPanel />;
      case "classes":
        return <ClassesPanel />;
      case "medical-certificates":
        return <MedicalCertificatesPanel />;
      case "attendance":
        return <AttendancePanel />;
      case "payments":
        return <PaymentsPanel />;
      case "notifications":
        return <NotificationHistoryPanel />;
      default:
        return <AdminOverviewPanel user={user} onNavigate={setActiveSection} />;
    }
  };

  return (
    <div style={{ ...styles.wrapper, ...(isMobile ? styles.wrapperMobile : {}) }}>
      <AdminSidebar
        activeSection={activeSection}
        setActiveSection={setActiveSection}
        handleLogout={handleLogout}
      />

      <div style={{ ...styles.main, ...(isMobile ? styles.mainMobile : {}) }}>
        <header style={{ ...styles.topbar, ...(isMobile ? styles.topbarMobile : {}) }}>
          <div>
            <h1 style={{ ...styles.title, ...(isMobile ? styles.titleMobile : {}) }}>¡Hola, {user?.first_name || user?.username || "Admin"}!</h1>
            <p style={styles.subtitle}>Bienvenido al panel de administración de GymManager</p>
          </div>

          <div style={{ ...styles.topActions, ...(isMobile ? { display: "none" } : {}) }}>
            <button
              type="button"
              onClick={() => setActiveSection("notifications")}
              style={styles.iconBtn}
              aria-label="Ver notificaciones"
              title="Ver notificaciones"
            >
              🔔
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("dashboard")}
              style={styles.avatar}
              aria-label="Ir al dashboard"
              title="Ir al dashboard"
            >
              {(user?.username || "A").charAt(0).toUpperCase()}
            </button>
          </div>
        </header>

        <section style={{ ...styles.content, ...(isMobile ? styles.contentMobile : {}) }}>{renderPanel()}</section>
      </div>
    </div>
  );
}

const styles = {
  wrapper: {
    display: "flex",
    minHeight: "100vh",
    background:
      "linear-gradient(135deg, #eef4ff 0%, #f6f8fc 45%, #eef7ff 100%)",
    fontFamily: "Inter, Arial, sans-serif",
  },
  wrapperMobile: { flexDirection: "column" },
  main: {
    flex: 1,
    minWidth: 0,
    padding: "24px 28px",
  },
  mainMobile: { padding: "14px 12px" },
  topbarMobile: { padding: "14px 16px", marginBottom: "14px", borderRadius: "16px" },
  titleMobile: { fontSize: "1.4rem" },
  contentMobile: { overflowX: "auto" },
  topbar: {
    background: "rgba(255,255,255,0.75)",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    border: "1px solid rgba(255,255,255,0.7)",
    boxShadow: "0 10px 30px rgba(30, 41, 59, 0.08)",
    borderRadius: "22px",
    padding: "22px 24px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "24px",
  },
  title: {
    margin: 0,
    fontSize: "2rem",
    fontWeight: 800,
    color: "#132238",
  },
  subtitle: {
    margin: "8px 0 0 0",
    color: "#64748b",
    fontSize: "0.98rem",
  },
  topActions: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  iconBtn: {
    width: "42px",
    height: "42px",
    borderRadius: "50%",
    border: "1px solid #dbe4f0",
    background: "white",
    cursor: "pointer",
    fontSize: "1rem",
    boxShadow: "0 4px 12px rgba(0,0,0,0.04)",
  },
  avatar: {
    width: "42px",
    height: "42px",
    borderRadius: "50%",
    background: "linear-gradient(135deg, #2563eb, #14b8a6)",
    color: "white",
    display: "grid",
    placeItems: "center",
    fontWeight: 700,
    border: "none",
    cursor: "pointer",
    boxShadow: "0 8px 20px rgba(37,99,235,0.25)",
  },
  content: {
    marginTop: "8px",
  },
};
