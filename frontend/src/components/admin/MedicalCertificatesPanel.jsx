import { useCallback, useEffect, useState } from "react";
import Modal from "../Modal";
import {
    getMedicalCertificatesRequest,
    reviewMedicalCertificateRequest,
    openMedicalCertificateFile,
} from "../../services/api";
import EmptyState from "../EmptyState";
import FormField from "../FormField";
import TablePagination from "../TablePagination";
import { useTablePagination } from "../../hooks/useTablePagination";

export default function MedicalCertificatesPanel() {
    const [certificates, setCertificates] = useState([]);
    const [statusFilter, setStatusFilter] = useState("pending");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [rejectingId, setRejectingId] = useState(null);
    const [rejectionReason, setRejectionReason] = useState("");
    const [rejectionError, setRejectionError] = useState("");
    const [reviewingId, setReviewingId] = useState(null);

    const fetchCertificates = useCallback(async () => {
        try {
            const data = await getMedicalCertificatesRequest(statusFilter);
            setCertificates(data);
            setError("");
        } catch (err) {
            setError(err.message);
        }
    }, [statusFilter]);

    useEffect(() => {
        fetchCertificates();
    }, [fetchCertificates]);

    const handleApprove = async (id) => {
        if (reviewingId !== null) return;
        try {
            setReviewingId(id);
            await reviewMedicalCertificateRequest(id, "approved");
            setMessage("Apto medico aprobado");
            setError("");
            fetchCertificates();
        } catch (err) {
            setError(err.message);
        } finally {
            setReviewingId(null);
        }
    };

    const handleReject = async (id) => {
        if (reviewingId !== null) return;
        if (!rejectionReason.trim()) {
            setRejectionError("Indicá el motivo del rechazo para poder rechazar el apto.");
            return;
        }
        setRejectionError("");

        try {
            setReviewingId(id);
            await reviewMedicalCertificateRequest(id, "rejected", rejectionReason);
            setMessage("Apto medico rechazado");
            setError("");
            setRejectingId(null);
            setRejectionReason("");
            fetchCertificates();
        } catch (err) {
            setError(err.message);
        } finally {
            setReviewingId(null);
        }
    };

    const statusLabel = {
        pending: "Pendiente",
        approved: "Aprobado",
        rejected: "Rechazado",
    };
    const certificatesPagination = useTablePagination(certificates, 6, statusFilter);

    return (
        <div>
            <div style={styles.headerRow}>
                <h2>Solicitudes de Aptos Medicos</h2>

                <FormField id="certificate-status-filter" label="Estado de la solicitud">
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        style={styles.select}
                    >
                        <option value="">Todos</option>
                        <option value="pending">Pendientes</option>
                        <option value="approved">Aprobados</option>
                        <option value="rejected">Rechazados</option>
                    </select>
                </FormField>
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

            <table style={styles.table}>
                <thead>
                <tr>
                    <th style={styles.th}>Usuario</th>
                    <th style={styles.th}>DNI</th>
                    <th style={styles.th}>Archivo</th>
                    <th style={styles.th}>Estado</th>
                    <th style={styles.th}>Subido</th>
                    <th style={styles.th}>Acciones</th>
                </tr>
                </thead>

                <tbody>
                {certificatesPagination.pageItems.map((certificate) => (
                    <tr key={certificate.medical_certificate_id}>
                        <td style={styles.td}>
                            {certificate.first_name} {certificate.last_name}
                            <br />
                            <span style={styles.muted}>{certificate.username}</span>
                        </td>
                        <td style={styles.td}>{certificate.dni}</td>
                        <td style={styles.td}>{certificate.file_name}</td>
                        <td style={styles.td}>{statusLabel[certificate.status]}</td>
                        <td style={styles.td}>
                            {new Date(certificate.uploaded_at).toLocaleDateString("es-AR")}
                        </td>
                        <td style={styles.td}>
                            <button
                                onClick={() => openMedicalCertificateFile(certificate.medical_certificate_id)}
                                style={styles.viewBtn}
                            >
                                Ver
                            </button>

                            {certificate.status === "pending" && (
                                <>
                                    <button
                                        onClick={() => handleApprove(certificate.medical_certificate_id)}
                                        disabled={reviewingId !== null}
                                        style={styles.approveBtn}
                                    >
                                        {reviewingId === certificate.medical_certificate_id ? "Procesando..." : "Aprobar"}
                                    </button>

                                    <button
                                        onClick={() => setRejectingId(certificate.medical_certificate_id)}
                                        disabled={reviewingId !== null}
                                        style={styles.rejectBtn}
                                    >
                                        Rechazar
                                    </button>
                                </>
                            )}
                        </td>
                    </tr>
                ))}
                </tbody>
            </table>
            <TablePagination pagination={certificatesPagination} itemLabel="aptos médicos" />

            {certificates.length === 0 && (
                <EmptyState icon="🩺" title="No hay aptos médicos para mostrar" description="Cuando un socio suba su apto médico, aparecerá acá para que lo apruebes o lo rechaces." compact />
            )}

            {rejectingId && (
                <div style={styles.modalOverlay}>
                    <div style={styles.modal} role="dialog" aria-modal="true" aria-labelledby="reject-certificate-title">
                        <h3 id="reject-certificate-title">Rechazar apto medico</h3>

                        <FormField id="rejection-reason" label="Motivo del rechazo" required help="El socio ve este motivo y puede subir un nuevo apto." error={rejectionError}>
                            <textarea
                                value={rejectionReason}
                                onChange={(e) => { setRejectionReason(e.target.value); setRejectionError(""); }}
                                placeholder="Ej.: El documento no es legible"
                                style={styles.textarea}
                            />
                        </FormField>

                        <div style={styles.modalActions}>
                            <button
                                onClick={() => {
                                    setRejectingId(null);
                                    setRejectionReason("");
                                    setRejectionError("");
                                }}
                                style={styles.cancelBtn}
                            >
                                Cancelar
                            </button>

                            <button
                                onClick={() => handleReject(rejectingId)}
                                disabled={reviewingId !== null}
                                style={styles.rejectBtn}
                            >
                                {reviewingId === rejectingId ? "Procesando..." : "Confirmar rechazo"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

const styles = {
    headerRow: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" },
    select: { padding: "10px", borderRadius: "6px", border: "1px solid #cbd5e1" },
    table: { width: "100%", borderCollapse: "collapse", background: "white", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" },
    th: { background: "#0b5ed7", color: "white", padding: "12px", textAlign: "left" },
    td: { padding: "12px", borderBottom: "1px solid #e5e7eb" },
    muted: { color: "#64748b", fontSize: "0.85rem" },
    viewBtn: { marginRight: "8px", padding: "7px 10px", border: "none", borderRadius: "6px", background: "#475569", color: "white", cursor: "pointer" },
    approveBtn: { marginRight: "8px", padding: "7px 10px", border: "none", borderRadius: "6px", background: "#16a34a", color: "white", cursor: "pointer" },
    rejectBtn: { padding: "7px 10px", border: "none", borderRadius: "6px", background: "#dc2626", color: "white", cursor: "pointer" },
    success: { color: "#166534", background: "#dcfce7", padding: "10px", borderRadius: "8px" },
    error: { color: "#991b1b", background: "#fee2e2", padding: "10px", borderRadius: "8px" },
    empty: { color: "#64748b", marginTop: "1rem" },
    modalOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", zIndex: 999 },
    modal: { width: "420px", background: "white", padding: "1.5rem", borderRadius: "14px", boxShadow: "0 20px 40px rgba(0,0,0,0.2)" },
    textarea: { width: "100%", minHeight: "100px", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", boxSizing: "border-box" },
    modalActions: { display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "1rem" },
    cancelBtn: { padding: "8px 12px", border: "none", borderRadius: "6px", background: "#94a3b8", color: "white", cursor: "pointer" },
};
