import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import MembershipPanel from "../components/user/MembershipPanel";
import RecommendationsPanel from "../components/user/RecommendationsPanel";
import Modal from "../components/Modal";
import EmptyState from "../components/EmptyState";
import FormField from "../components/FormField";
import TablePagination from "../components/TablePagination";
import { useTablePagination } from "../hooks/useTablePagination";
import MemberSummary from "../components/user/MemberSummary";
import {
  getPlansRequest,
  logoutRequest,
  getClassesRequest,
  getUserBookingsRequest,
  createBookingRequest,
  cancelBookingRequest,
  getMyMedicalCertificateRequest,
  uploadMedicalCertificateRequest,
  openMedicalCertificateFile,
  getMyPaymentsRequest,
} from "../services/api";
import { getArgentinaDate, isFutureClassSlot } from "../utils/argentinaTime";

// Mismas reglas que valida el backend al recibir el apto; acá se anticipan para
// avisar junto al campo antes de enviar.
const MEDICAL_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MEDICAL_FILE_MAX_BYTES = 5 * 1024 * 1024;
const DAYS_PER_WEEK = 7;

const addCalendarDays = (dateString, days) => new Date(
  Date.parse(`${dateString}T00:00:00Z`) + days * 24 * 60 * 60 * 1000
).toISOString().slice(0, 10);

const validateMedicalFile = (file) => {
  if (!file) return "Elegí el archivo del apto médico antes de enviarlo.";
  if (!MEDICAL_FILE_TYPES.includes(file.type)) return "El formato no está permitido. Subí un PDF, JPG, PNG o WebP.";
  if (file.size > MEDICAL_FILE_MAX_BYTES) {
    return `El archivo no puede superar 5 MB (tamaño actual: ${(file.size / 1024 / 1024).toFixed(2)} MB).`;
  }
  return "";
};

export default function UserDashboard() {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState(() =>
      new URLSearchParams(window.location.search).has("payment") ? "membership" : "classes"
  );
  const [currentUser, setCurrentUser] = useState(
      JSON.parse(localStorage.getItem("user") || "{}")
  );

  const [plans, setPlans] = useState([]);
  const [classes, setClasses] = useState([]);
  const [myBookings, setMyBookings] = useState([]);

  const [medicalCertificate, setMedicalCertificate] = useState(null);
  const [medicalFile, setMedicalFile] = useState(null);
  const [medicalFileError, setMedicalFileError] = useState("");
  const [uploadingMedicalCertificate, setUploadingMedicalCertificate] = useState(false);
  const [myPayments, setMyPayments] = useState([]);
  const [membership, setMembership] = useState(null);
  const [loadingData, setLoadingData] = useState(true);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [bookingClassId, setBookingClassId] = useState(null);
  const [scheduleWeekOffset, setScheduleWeekOffset] = useState(0);

  const [confirmModal, setConfirmModal] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const fetchMedicalCertificate = async () => {
    try {
      const data = await getMyMedicalCertificateRequest();
      setMedicalCertificate(data);
    } catch (err) {
      setError(err.message);
    }
  };

  const fetchData = async () => {
    try {
      const [plansData, classesData, bookingsData] =
          await Promise.all([
            getPlansRequest(),
            getClassesRequest(),
            getUserBookingsRequest(),
          ]);

      const filteredPlans = plansData.filter((p) => p.status === "active");
      setPlans(filteredPlans);

      const filteredClasses = classesData.filter(
          (gymClass) => {
            if (!["active", "scheduled"].includes(gymClass.status)) return false;
            return isFutureClassSlot(gymClass.class_date, gymClass.start_time);
          }
      );
      setClasses(filteredClasses);

      setMyBookings(bookingsData);
      setError("");

      // La membresía alimenta el resumen; si falla, el resto del panel sigue funcionando.
      try {
        const paymentsData = await getMyPaymentsRequest();
        setMembership(paymentsData.membership || null);
      } catch (membershipErr) {
        console.error("Error fetching membership:", membershipErr);
      }

      // Fetch medical certificate separately so it doesn't break other data
      try {
        const certificateData = await getMyMedicalCertificateRequest();
        setMedicalCertificate(certificateData);
      } catch (certErr) {
        console.error("Error fetching medical certificate:", certErr);
        setMedicalCertificate(null);
      }
    } catch (err) {
      console.error("Error in fetchData:", err);
      setError("Error al cargar los datos del sistema.");
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const clearMessages = () => {
    setMessage("");
    setError("");
  };

  // El backend es quien valida la regla; acá solo se anticipa para explicarla.
  const currentPlan = plans.find(
    (plan) => Number(plan.plan_id) === Number(membership?.plan_id ?? currentUser.plan_id)
  );
  const planIncludesPremium = Boolean(currentPlan?.includes_premium);

  const handleBookClass = async (classId) => {
    if (bookingClassId !== null) return;
    clearMessages();

    if (!currentUser.plan_id) {
      setError("Debes adquirir una membresía antes de reservar clases.");
      setActiveTab("membership");
      return;
    }

    if (!medicalCertificate || medicalCertificate.status !== "approved") {
      setError("Necesitas tener el apto médico aprobado para reservar clases.");
      setActiveTab("medical-certificate");
      return;
    }

    try {
      setBookingClassId(classId);
      await createBookingRequest({ class_id: classId });
      setMessage("Reserva confirmada con éxito.");
      setError("");
      await fetchData();
    } catch (err) {
      setError(err.message);
      setMessage("");
    } finally {
      setBookingClassId(null);
    }
  };

  const handleCancelBooking = (bookingId) => {
    setConfirmModal({
      title: "Cancelar Reserva",
      message: "¿Seguro que quieres cancelar esta reserva?"
    });
    setConfirmAction(() => async () => {
      try {
        await cancelBookingRequest(bookingId);
        setMessage("Reserva cancelada.");
        setError("");
        setConfirmModal(null);
        fetchData();
      } catch (err) {
        setError(err.message);
      }
    });
  };

  const handleConfirmAction = async () => {
    if (confirmAction) {
      await confirmAction();
    }
    setConfirmModal(null);
    setConfirmAction(null);
  };

  const handleUploadMedicalCertificate = async (e) => {
    e.preventDefault();

    if (uploadingMedicalCertificate) return;

    const fileError = validateMedicalFile(medicalFile);
    if (fileError) {
      setMedicalFileError(fileError);
      return;
    }
    setMedicalFileError("");

    try {
      setUploadingMedicalCertificate(true);
      const fileData = await fileToBase64(medicalFile);

      const result = await uploadMedicalCertificateRequest({
        file_name: medicalFile.name,
        mime_type: medicalFile.type,
        file_data: fileData,
      });

      setMessage(result.message);
      setError("");
      setMedicalFile(null);
      await fetchMedicalCertificate();
    } catch (err) {
      // Los rechazos del backend (formato, tamaño, contenido) se asocian al campo del archivo.
      setMedicalFileError(err.message);
      setMessage("");
    } finally {
      setUploadingMedicalCertificate(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutRequest();
    } catch (e) {
      console.log(e);
    }

    localStorage.clear();
    navigate("/");
  };


  const handleMembershipUpdated = useCallback((updatedMembership) => {
    setCurrentUser((previousUser) => {
      const updatedUser = {
        ...previousUser,
        plan_id: updatedMembership.plan_id,
        plan_expiration_date: updatedMembership.plan_expiration_date,
      };
      localStorage.setItem("user", JSON.stringify(updatedUser));
      return updatedUser;
    });
  }, []);
  const goTo = (target) => {
    clearMessages();
    if (target === "schedule") {
      document.getElementById("cartelera")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setActiveTab(target);
  };

  const formatDate = (dateString) =>
      new Date(`${String(dateString).slice(0, 10)}T12:00:00`).toLocaleDateString("es-AR", {
        weekday: "long",
        month: "short",
        day: "numeric",
      });

  const scheduleStart = addCalendarDays(getArgentinaDate(), scheduleWeekOffset * DAYS_PER_WEEK);
  const scheduleEnd = addCalendarDays(scheduleStart, DAYS_PER_WEEK - 1);
  const weeklyClasses = classes
    .filter((gymClass) => {
      const classDate = String(gymClass.class_date || "").slice(0, 10);
      return classDate >= scheduleStart && classDate <= scheduleEnd;
    })
    .sort((a, b) => (
      String(a.class_date).localeCompare(String(b.class_date))
      || String(a.start_time).localeCompare(String(b.start_time))
    ));

  const certificateStatusText = {
    pending: "Pendiente de revision",
    approved: "Aprobado",
    rejected: "Rechazado",
  };
  const paymentStatusText = {
    approved: "Aprobado",
    pending: "Pendiente",
    rejected: "Rechazado",
    cancelled: "Cancelado",
    error: "Error",
  };

  const paymentsPagination = useTablePagination(myPayments);

  return (
      <div style={styles.container}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.title}>Panel de Usuario</h1>
            <p style={styles.subtitle}>
              Bienvenido, {currentUser.first_name || currentUser.username}
            </p>
          </div>

          <button onClick={handleLogout} style={styles.logoutBtn}>
            Cerrar sesión
          </button>
        </div>

        <div style={styles.tabs}>
          <button
              onClick={() => {
                setActiveTab("classes");
                clearMessages();
              }}
              style={activeTab === "classes" ? styles.activeTab : styles.tab}
          >
            Mis Clases
          </button>

          <button
              onClick={() => {
                setActiveTab("recommendations");
                clearMessages();
              }}
              style={activeTab === "recommendations" ? styles.activeTab : styles.tab}
          >
            Recomendaciones
          </button>

          <button
              onClick={() => {
                setActiveTab("membership");
                clearMessages();
              }}
              style={activeTab === "membership" ? styles.activeTab : styles.tab}
          >
            Mi Membresía
          </button>

          <button
              onClick={() => {
                setActiveTab("medical-certificate");
                clearMessages();
              }}
              style={
                activeTab === "medical-certificate" ? styles.activeTab : styles.tab
              }
          >
            Apto Médico
          </button>

          <button
              onClick={async () => {
                setActiveTab("payments");
                clearMessages();
                try {
                  const data = await getMyPaymentsRequest();
                  setMyPayments(data.payments || []);
                } catch (err) {
                  setError(err.message);
                }
              }}
              style={activeTab === "payments" ? styles.activeTab : styles.tab}
          >
            Mis Pagos
          </button>
        </div>

        {message && <p style={styles.success}>{message}</p>}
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

        {activeTab === "classes" && (
            <div>
              {loadingData ? (
                  <p style={{ color: "#64748b" }} role="status">Cargando tu panel...</p>
              ) : (
                  <MemberSummary
                      membership={membership}
                      currentUser={currentUser}
                      plans={plans}
                      bookings={myBookings}
                      certificate={medicalCertificate}
                      onNavigate={goTo}
                  />
              )}

              <h2>Mis Reservas Confirmadas</h2>

              <div style={styles.grid}>
                {!loadingData && myBookings.length === 0 ? (
                    <EmptyState
                        icon="📅"
                        title="Todavía no tenés reservas"
                        description={currentUser.plan_id
                          ? "Elegí una clase de la cartelera y reservá tu lugar. Acá vas a ver tus próximas clases."
                          : "Para reservar clases primero necesitás un plan activo. Cuando lo tengas, tus próximas clases aparecen acá."}
                        actionLabel={currentUser.plan_id ? "Ver cartelera" : "Ver planes"}
                        onAction={() => goTo(currentUser.plan_id ? "schedule" : "membership")}
                    />
                ) : (
                    myBookings.map((booking) => (
                        <div
                            key={booking.booking_id}
                            style={{ ...styles.card, borderLeft: "4px solid #16a34a" }}
                        >
                          <h3 style={{ margin: "0 0 10px 0" }}>
                            {booking.class_name}
                          </h3>
                          <p>
                    <span style={{ textTransform: "capitalize" }}>
                      {formatDate(booking.class_date)}
                    </span>
                          </p>
                          <p>
                            {booking.start_time.slice(0, 5)} a{" "}
                            {booking.end_time.slice(0, 5)}
                          </p>
                          <p>Prof. {booking.instructor_first_name && booking.instructor_last_name ? `${booking.instructor_first_name} ${booking.instructor_last_name}` : (booking.instructor_first_name || booking.instructor_last_name || "Asignado")}</p>

                          <button
                              onClick={() => handleCancelBooking(booking.booking_id)}
                              style={styles.cancelBtn}
                          >
                            Cancelar Reserva
                          </button>
                        </div>
                    ))
                )}
              </div>

              <section id="cartelera" style={styles.scheduleSection}>
                <div style={styles.scheduleHeader}>
                  <div>
                    <h2 style={{ margin: 0 }}>Cartelera de Clases Disponibles</h2>
                    <p style={styles.scheduleRange} aria-live="polite">
                      {scheduleWeekOffset === 0 ? "Próximos 7 días" : "Semana seleccionada"}: {formatDate(scheduleStart)} a {formatDate(scheduleEnd)}
                    </p>
                  </div>
                  <div style={styles.scheduleControls}>
                    <button
                      type="button"
                      onClick={() => setScheduleWeekOffset((current) => Math.max(0, current - 1))}
                      disabled={scheduleWeekOffset === 0}
                      style={{ ...styles.scheduleButton, ...(scheduleWeekOffset === 0 ? styles.scheduleButtonDisabled : {}) }}
                    >
                      ← Semana anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleWeekOffset((current) => current + 1)}
                      style={styles.scheduleButton}
                    >
                      Semana siguiente →
                    </button>
                  </div>
                </div>

                <div style={styles.grid}>
                {!loadingData && weeklyClasses.length === 0 && (
                    <EmptyState
                        icon="🗓️"
                        title="No hay clases disponibles esta semana"
                        description="Probá con la semana siguiente o pedile una sugerencia al asistente."
                        actionLabel="Pedir una recomendación"
                        onAction={() => goTo("recommendations")}
                    />
                )}
                {weeklyClasses.map((cls) => {
                  const isBooked = myBookings.some(
                      (booking) => booking.class_id === cls.class_id
                  );
                  const isBooking = bookingClassId === cls.class_id;
                  const bookingInProgress = bookingClassId !== null;
                  const premiumLocked = Boolean(cls.is_premium) && Boolean(currentUser.plan_id) && !planIncludesPremium;

                  return (
                      <div key={cls.class_id} style={styles.card}>
                        <h3 style={{ margin: "0 0 10px 0" }}>
                          {cls.class_name}
                          {cls.is_premium && <span style={styles.premiumBadge}>Premium</span>}
                        </h3>
                        <p>
                    <span style={{ textTransform: "capitalize" }}>
                      {formatDate(cls.class_date)}
                    </span>
                        </p>
                        <p>
                          {cls.start_time.slice(0, 5)} a {cls.end_time.slice(0, 5)}
                        </p>
                        {cls.capacity ? (
                          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>Cupo: {cls.capacity} personas</p>
                        ) : null}

                        {premiumLocked && (
                          <p role="note" style={styles.premiumNotice}>
                            Clase premium: tu plan {currentPlan?.plan_type || "actual"} no la incluye. Cambiá a un plan con clases premium para reservarla.
                          </p>
                        )}

                        <button
                            onClick={() => (premiumLocked ? goTo("membership") : handleBookClass(cls.class_id))}
                            disabled={isBooked || bookingInProgress}
                            style={{
                              ...styles.button,
                              background: (isBooked || bookingInProgress) ? "#94a3b8" : "#2563eb",
                              cursor: (isBooked || bookingInProgress) ? "not-allowed" : "pointer",
                            }}
                        >
                          {isBooked ? "Ya estas anotado" : isBooking ? "Reservando..." : premiumLocked ? "Ver planes con premium" : "Reservar Lugar"}
                        </button>
                      </div>
                  );
                })}
                </div>
              </section>
            </div>
        )}

        {activeTab === "membership" && (
            <MembershipPanel
                plans={plans}
                currentUser={currentUser}
                onMembershipUpdated={handleMembershipUpdated}
            />
        )}

        {activeTab === "recommendations" && <RecommendationsPanel />}
        {activeTab === "medical-certificate" && (
            <div>
              <div
                  style={{
                    ...styles.card,
                    marginBottom: "1.5rem",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                  }}
              >
                <h2>Apto medico</h2>

                {medicalCertificate ? (
                    <>
                      <p>
                        Estado:{" "}
                        <strong>
                          {certificateStatusText[medicalCertificate.status] ||
                              medicalCertificate.status}
                        </strong>
                      </p>

                      <p>
                        Archivo: <strong>{medicalCertificate.file_name}</strong>
                      </p>

                      {medicalCertificate.rejection_reason && (
                          <p style={{ color: "#dc2626" }}>
                            Motivo del rechazo: {medicalCertificate.rejection_reason}
                          </p>
                      )}

                      <button
                          type="button"
                          onClick={() =>
                              openMedicalCertificateFile(
                                  medicalCertificate.medical_certificate_id
                              )
                          }
                          style={styles.secondaryBtn}
                      >
                        Ver archivo enviado
                      </button>
                    </>
                ) : (
                    <EmptyState
                        icon="🩺"
                        title="Todavía no subiste tu apto médico"
                        description="Es un requisito para reservar clases. Subí una foto o un PDF desde el formulario de abajo; lo revisamos y te avisamos cuando esté aprobado."
                        compact
                    />
                )}
              </div>

              {(!medicalCertificate || medicalCertificate.status === "rejected") && (
                  <form onSubmit={handleUploadMedicalCertificate} style={styles.card}>
                    <h3 style={{ marginTop: 0 }}>
                      {medicalCertificate?.status === "rejected" ? "Enviar nuevo apto" : "Subir nuevo apto"}
                    </h3>

                    <FormField id="medical-certificate-file" label="Archivo del apto médico" required help="PDF, JPG, PNG o WebP de hasta 5 MB. Lo revisa el gimnasio antes de habilitarte a reservar." error={medicalFileError}>
                        <input
                            type="file"
                            accept=".pdf,image/png,image/jpeg,image/webp"
                            disabled={uploadingMedicalCertificate}
                            onChange={(e) => {
                                const file = e.target.files[0] || null;
                                setMedicalFile(file);
                                setMedicalFileError(file ? validateMedicalFile(file) : "");
                            }}
                            style={styles.input}
                        />
                    </FormField>

                    <button
                        type="submit"
                        disabled={uploadingMedicalCertificate}
                        style={{
                          ...styles.button,
                          opacity: uploadingMedicalCertificate ? 0.6 : 1,
                          cursor: uploadingMedicalCertificate ? "not-allowed" : "pointer",
                        }}
                    >
                      {uploadingMedicalCertificate ? "Enviando..." : "Enviar a revision"}
                    </button>
                  </form>
              )}
            </div>
        )}

        {confirmModal && (
            <div style={styles.modalOverlay}>
              <div style={styles.modal}>
                <h3 style={{ marginTop: 0, color: "#132238" }}>{confirmModal.title}</h3>
                <p style={{ color: "#475569", marginBottom: "1.5rem" }}>{confirmModal.message}</p>
                <div style={styles.modalActions}>
                  <button
                      onClick={() => {
                        setConfirmModal(null);
                        setConfirmAction(null);
                      }}
                      style={styles.modalCancelBtn}
                  >
                    Cancelar
                  </button>
                  <button
                      onClick={handleConfirmAction}
                      style={styles.modalConfirmBtn}
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            </div>
        )}

        {activeTab === "payments" && (
          <div>
            <h2 style={{ marginBottom: "1.5rem" }}>Mis Pagos</h2>
            {myPayments.length === 0 ? (
              <EmptyState
                  icon="🧾"
                  title="Todavía no tenés pagos registrados"
                  description="Cuando pagues un plan, el comprobante y su estado aparecen acá."
                  actionLabel="Ver planes"
                  onAction={() => goTo("membership")}
              />
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={styles.paymentsTable}>
                  <thead>
                    <tr>
                      <th style={styles.pth}>#</th>
                      <th style={styles.pth}>Plan</th>
                      <th style={styles.pth}>Monto</th>
                      <th style={styles.pth}>Fecha</th>
                      <th style={styles.pth}>Vencimiento</th>
                      <th style={styles.pth}>Método</th>
                      <th style={styles.pth}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentsPagination.pageItems.map((p) => (
                      <tr key={p.payment_id}>
                        <td style={styles.ptd}>{p.payment_id}</td>
                        <td style={styles.ptd}>{p.plan_type || "-"}</td>
                        <td style={styles.ptd}>${Number(p.amount).toLocaleString("es-AR")}</td>
                        <td style={styles.ptd}>{p.payment_date ? new Date(p.payment_date).toLocaleDateString("es-AR") : "-"}</td>
                        <td style={styles.ptd}>{p.expiry_date ? new Date(p.expiry_date).toLocaleDateString("es-AR") : "-"}</td>
                        <td style={styles.ptd}>{p.payment_method || "-"}</td>
                        <td style={styles.ptd}>
                          <span style={{
                            padding: "3px 10px", borderRadius: "12px", fontSize: "0.8rem", fontWeight: "bold",
                            backgroundColor: p.payment_status === "approved"
                              ? "#dcfce7"
                              : p.payment_status === "pending"
                                ? "#fef9c3"
                                : p.payment_status === "cancelled"
                                  ? "#e2e8f0"
                                  : "#fee2e2",
                            color: p.payment_status === "approved"
                              ? "#15803d"
                              : p.payment_status === "pending"
                                ? "#854d0e"
                                : p.payment_status === "cancelled"
                                  ? "#475569"
                                  : "#b91c1c",
                          }}>
                            {paymentStatusText[p.payment_status] || p.payment_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <TablePagination pagination={paymentsPagination} itemLabel="pagos" />
              </div>
            )}
          </div>
        )}
      </div>
  );
}

const styles = {
  premiumBadge: { marginLeft: "8px", padding: "2px 8px", borderRadius: "999px", background: "#fef3c7", color: "#92400e", fontSize: "0.72rem", fontWeight: 700, verticalAlign: "middle" },
  premiumNotice: { margin: "0 0 10px", padding: "8px 10px", borderRadius: "6px", background: "#fef3c7", color: "#92400e", fontSize: "0.85rem", lineHeight: 1.4 },
  container: {
    padding: "2rem",
    backgroundColor: "#f5f7fb",
    minHeight: "100vh",
    fontFamily: "sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    marginBottom: "2rem",
  },
  title: {
    margin: 0,
    color: "#0f172a",
  },
  subtitle: {
    marginTop: "0.4rem",
    color: "#64748b",
  },
  logoutBtn: {
    padding: "10px 16px",
    backgroundColor: "#dc3545",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "bold",
    whiteSpace: "nowrap",
  },
  tabs: {
    display: "flex",
    gap: "10px",
    marginBottom: "1.5rem",
    borderBottom: "2px solid #e2e8f0",
    paddingBottom: "10px",
    overflowX: "auto",
  },
  tab: {
    flexShrink: 0,
    whiteSpace: "nowrap",
    padding: "10px 20px",
    background: "transparent",
    border: "none",
    fontSize: "1rem",
    color: "#64748b",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeTab: {
    flexShrink: 0,
    whiteSpace: "nowrap",
    padding: "10px 20px",
    background: "#2563eb",
    border: "none",
    borderRadius: "8px",
    fontSize: "1rem",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: "1.5rem",
  },
  scheduleSection: { marginTop: "2rem", scrollMarginTop: "1rem" },
  scheduleHeader: { display: "flex", justifyContent: "space-between", alignItems: "end", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" },
  scheduleRange: { margin: "0.35rem 0 0", color: "#64748b", textTransform: "capitalize" },
  scheduleControls: { display: "flex", gap: "0.6rem", flexWrap: "wrap" },
  scheduleButton: { padding: "0.6rem 0.85rem", border: "1px solid #bfdbfe", borderRadius: "8px", background: "white", color: "#1d4ed8", cursor: "pointer", fontWeight: 700 },
  scheduleButtonDisabled: { color: "#94a3b8", borderColor: "#e2e8f0", cursor: "not-allowed" },
  card: {
    background: "white",
    padding: "1.5rem",
    borderRadius: "14px",
    boxShadow: "0 4px 14px rgba(0,0,0,0.05)",
  },
  input: {
    width: "100%",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    boxSizing: "border-box",
    marginBottom: "1rem",
  },
  button: {
    marginTop: "1rem",
    width: "100%",
    padding: "12px",
    color: "white",
    background: "#2563eb",
    border: "none",
    borderRadius: "8px",
    fontWeight: "bold",
    cursor: "pointer",
  },
  secondaryBtn: {
    marginTop: "1rem",
    padding: "10px 14px",
    color: "white",
    background: "#475569",
    border: "none",
    borderRadius: "8px",
    fontWeight: "bold",
    cursor: "pointer",
  },
  cancelBtn: {
    marginTop: "1rem",
    width: "100%",
    padding: "10px",
    color: "#dc3545",
    background: "transparent",
    border: "1px solid #dc3545",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  success: {
    color: "#16a34a",
    fontWeight: "bold",
    padding: "10px",
    background: "#dcfce7",
    borderRadius: "8px",
    marginBottom: "1rem",
  },
  error: {
    color: "#dc3545",
    fontWeight: "bold",
    padding: "10px",
    background: "#fee2e2",
    borderRadius: "8px",
    marginBottom: "1rem",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.45)",
    display: "grid",
    placeItems: "center",
    zIndex: 999,
  },
  modal: {
    width: "420px",
    background: "white",
    padding: "1.5rem",
    borderRadius: "14px",
    boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
  },
  modalActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
  },
  modalCancelBtn: {
    padding: "10px 16px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    background: "white",
    color: "#475569",
    cursor: "pointer",
    fontWeight: "bold",
  },
  modalConfirmBtn: {
    padding: "10px 16px",
    border: "none",
    borderRadius: "8px",
    background: "#dc3545",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  paymentsTable: { width: "100%", borderCollapse: "collapse", backgroundColor: "white", borderRadius: "10px", overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.08)" },
  pth: { backgroundColor: "#0f172a", color: "white", padding: "12px 16px", textAlign: "left", fontSize: "0.85rem" },
  ptd: { padding: "12px 16px", borderBottom: "1px solid #f1f5f9", color: "#334155", fontSize: "0.9rem" },
};
