import { useState, useEffect } from "react";
import Modal from "../Modal";
import FormField from "../FormField";
import PlanComparison from "../PlanComparison";
import { getPlansRequest, createPlanRequest, updatePlanRequest, deactivatePlanRequest, reactivatePlanRequest } from "../../services/api";

const FORM_FIELDS = ["plan_type", "cost", "duration_value", "duration_unit", "class_limit", "includes_premium", "premium_monthly_limit", "benefits"];

export default function PlansPanel() {
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [modal, setModal] = useState({ isOpen: false, title: "", message: "", type: "info", onConfirm: null });


  const [formData, setFormData] = useState({
    plan_type: "",
    cost: "",
    duration: "",
    duration_value: "",
    duration_unit: "months",
    benefits: "",
    class_limit: "",
    includes_premium: "false",
    premium_monthly_limit: "",
  });

  const fetchPlans = async () => {
    try {
      const data = await getPlansRequest();
      setPlans(data);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setFieldErrors((current) => (current[e.target.name] ? { ...current, [e.target.name]: undefined } : current));
  };

    const handleSubmit = async (e) => {
      e.preventDefault();
      setFieldErrors({});

      try {
        if (editingPlan) {
          await updatePlanRequest(editingPlan, formData);
        } else {
          await createPlanRequest(formData);
        }

        setShowForm(false);
        setEditingPlan(null);
        fetchPlans();

        setFormData({
          plan_type: "",
          cost: "",
          duration: "",
          duration_value: "",
          duration_unit: "months",
          benefits: "",
          class_limit: "",
          includes_premium: "false",
          premium_monthly_limit: "",
        });
      } catch (err) {
        // El backend indica qué campo falló: se muestra junto al campo en vez de en un modal.
        if (err.field && FORM_FIELDS.includes(err.field)) {
          setFieldErrors({ [err.field]: err.message });
          return;
        }
        setModal({
          isOpen: true,
          title: "Error",
          message: err.message,
          type: "error",
          onConfirm: () => setModal({ ...modal, isOpen: false })
        });
      }
    };


    const handleEdit = (plan) => {
        setEditingPlan(plan.plan_id);
        setFieldErrors({});
        setShowForm(true);
        setFormData({
            plan_type: plan.plan_type || "",
            cost: plan.cost || "",
            duration: plan.duration || "",
            duration_value: plan.duration_value || "",
            duration_unit: plan.duration_unit || "months",
            benefits: plan.benefits || "",
            class_limit: plan.class_limit ?? "",
            includes_premium: plan.includes_premium ? "true" : "false",
            premium_monthly_limit: plan.premium_monthly_limit ?? "",
            });
        };


    const handleDeactivatePlan = async (planId) => {
          try {
            const result = await deactivatePlanRequest(planId);
            setModal({
              isOpen: true,
              title: "Plan desactivado",
              message: `${result.activeUsersCount} usuarios aún usan este plan y pueden seguir hasta que venza.`,
              type: "success",
              onConfirm: () => {
                setModal({ ...modal, isOpen: false });
                fetchPlans();
              }
            });
          } catch (err) {
            setModal({
              isOpen: true,
              title: "Error",
              message: err.message,
              type: "error",
              onConfirm: () => setModal({ ...modal, isOpen: false })
            });
          }
        };

    const handleReactivatePlan = async (planId) => {
          try {
            await reactivatePlanRequest(planId);
            setModal({
              isOpen: true,
              title: "Plan reactivado",
              message: "El plan ahora está activo nuevamente.",
              type: "success",
              onConfirm: () => {
                setModal({ ...modal, isOpen: false });
                fetchPlans();
              }
            });
          } catch (err) {
            setModal({
              isOpen: true,
              title: "Error",
              message: err.message,
              type: "error",
              onConfirm: () => setModal({ ...modal, isOpen: false })
            });
          }
        };
    const handleNewPlan = () => {
          setEditingPlan(null);
          setShowForm(true);

          setFormData({
            plan_type: "",
            cost: "",
            duration: "",
            duration_value: "",
            duration_unit: "months",
            benefits: "",
            class_limit: "",
            includes_premium: "false",
            premium_monthly_limit: "",
          });
        };

  return (
    <div>
      <div style={styles.headerRow}>
        <h2>Gestión de Planes</h2>
        <button
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              setEditingPlan(null);
            } else {
              handleNewPlan();
            }
          }}
          style={styles.primaryBtn}
        >
          {showForm ? "Cancelar" : "+ Nuevo Plan"}
        </button>
      </div>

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

      {showForm && (
        <form onSubmit={handleSubmit} style={styles.formCard}>
          <h3>Crear Nuevo Plan</h3>
          <p style={styles.legend}>Los campos con <span aria-hidden="true" style={{ color: "#b91c1c" }}>*</span> son obligatorios.</p>

          <div style={styles.grid}>
            <FormField id="plan-type" label="Nombre del plan" required help="Cómo se muestra a los socios. No puede repetirse entre planes activos." error={fieldErrors.plan_type}>
              <input name="plan_type" value={formData.plan_type} onChange={handleInputChange} required style={styles.input} />
            </FormField>
            <FormField id="plan-cost" label="Costo (ARS)" required help="Precio total del plan en pesos. Puede ser 0." error={fieldErrors.cost}>
              <input name="cost" type="number" min="0" value={formData.cost} onChange={handleInputChange} required style={styles.input} />
            </FormField>
            <FormField id="plan-duration-value" label="Duración" help="Número entero. Si lo dejás vacío se toma 1." error={fieldErrors.duration_value}>
              <input name="duration_value" type="number" value={formData.duration_value} onChange={handleInputChange} min="1" style={styles.input} />
            </FormField>
            <FormField id="plan-duration-unit" label="Unidad de duración" help="Máximos: 1440 minutos, 3650 días, 520 semanas o 120 meses." error={fieldErrors.duration_unit}>
              <select name="duration_unit" value={formData.duration_unit} onChange={handleInputChange} style={styles.input}>
                <option value="minutes">Minutos</option>
                <option value="days">Días</option>
                <option value="months">Meses</option>
                <option value="weeks">Semanas</option>
              </select>
            </FormField>
            <FormField id="plan-class-limit" label="Límite de reservas" help="Máximo de reservas futuras activas a la vez (mínimo 1). Vacío = sin límite. Al cancelar una reserva se libera un lugar." error={fieldErrors.class_limit}>
              <input name="class_limit" type="number" min="1" step="1" placeholder="Sin límite" value={formData.class_limit} onChange={handleInputChange} style={styles.input} />
            </FormField>
            <FormField id="plan-premium" label="Clases premium" help="Define si el plan puede reservar clases premium. Las clases estándar están disponibles para todos los planes. Se valida al reservar." error={fieldErrors.includes_premium}>
              <select name="includes_premium" value={formData.includes_premium} onChange={handleInputChange} style={styles.input}>
                <option value="false">No incluidas (solo clases estándar)</option>
                <option value="true">Incluidas (estándar y premium)</option>
              </select>
            </FormField>
            <FormField id="plan-premium-monthly-limit" label="Límite mensual de premium" help="Máximo de clases premium confirmadas por mes calendario. Vacío = sin límite; solo aplica si el plan incluye premium." error={fieldErrors.premium_monthly_limit}>
              <input name="premium_monthly_limit" type="number" min="1" step="1" placeholder="Sin límite" disabled={formData.includes_premium !== "true"} value={formData.premium_monthly_limit} onChange={handleInputChange} style={styles.input} />
            </FormField>
            <FormField id="plan-benefits" label="Beneficios" help="Texto para el socio y el mail de confirmación (hasta 500 caracteres)." error={fieldErrors.benefits}>
              <input name="benefits" value={formData.benefits} onChange={handleInputChange} style={styles.input} />
            </FormField>
          </div>

          <button type="submit" style={{ ...styles.primaryBtn, marginTop: "1rem" }}>
                {editingPlan ? "Actualizar Plan" : "Guardar Plan"}
          </button>
        </form>
      )}

      <PlanComparison plans={plans} />

      <table style={{ ...styles.table, marginTop: "1.5rem" }}>
        <thead>
          <tr>
            <th style={styles.th}>ID</th>
            <th style={styles.th}>Tipo</th>
            <th style={styles.th}>Costo</th>
            <th style={styles.th}>Duración</th>
            <th style={styles.th}>Límite</th>
            <th style={styles.th}>Clases premium</th>
            <th style={styles.th}>Tope premium/mes</th>
            <th style={styles.th}>Estado</th>
            <th style={styles.th}>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr key={plan.plan_id}>
              <td style={styles.td}>{plan.plan_id}</td>
              <td style={styles.td}>{plan.plan_type}</td>
              <td style={styles.td}>${plan.cost}</td>
              <td style={styles.td}>
                {plan.duration_value} {
                  plan.duration_unit === 'days' ? 'Día(s)' :
                  plan.duration_unit === 'weeks' ? 'Semana(s)' :
                  plan.duration_unit === 'minutes' ? 'Minuto(s)' :
                  'Mes(es)'
                }
              </td>
              <td style={styles.td}>{plan.class_limit === null || plan.class_limit === undefined ? "Sin límite" : `${plan.class_limit} reserva${Number(plan.class_limit) === 1 ? "" : "s"}`}</td>
              <td style={styles.td}>{plan.includes_premium ? "✓ Incluidas" : "— Solo estándar"}</td>
              <td style={styles.td}>{plan.includes_premium ? (plan.premium_monthly_limit ?? "Sin límite") : "—"}</td>
              <td style={styles.td}>{plan.status}</td>
              <td style={styles.td}>
                <button onClick={() => handleEdit(plan)} style={styles.editBtn}>
                  Editar
                </button>
                {plan.status === 'active' ? (
                  <button onClick={() => handleDeactivatePlan(plan.plan_id)} style={styles.deactivateBtn}>
                    Desactivar
                  </button>
                ) : (
                  <button onClick={() => handleReactivatePlan(plan.plan_id)} style={styles.reactivateBtn}>
                    Reactivar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Modal
        isOpen={modal.isOpen}
        title={modal.title}
        message={modal.message}
        type={modal.type}
        onConfirm={() => {
          modal.onConfirm?.();
        }}
        onCancel={() => setModal({ ...modal, isOpen: false })}
        confirmText={modal.type === "warning" ? "Confirmar" : "Aceptar"}
      />
    </div>
  );
}

const styles = {
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "1rem",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    marginTop: "1rem",
    backgroundColor: "white",
  },
  th: {
    backgroundColor: "#fd7e14",
    color: "white",
    padding: "12px",
    textAlign: "left",
  },
  td: {
    padding: "12px",
    borderBottom: "1px solid #ddd",
  },
  primaryBtn: {
    padding: "8px 16px",
    backgroundColor: "#fd7e14",
    color: "white",
    border: "none",
    borderRadius: "4px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  formCard: {
    backgroundColor: "#f8f9fa",
    padding: "1.5rem",
    borderRadius: "8px",
    border: "1px solid #ddd",
    marginBottom: "1rem",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "14px",
  },
  legend: { margin: "0 0 12px", fontSize: "0.82rem", color: "#64748b" },
  input: {
    padding: "8px",
    borderRadius: "4px",
    border: "1px solid #ccc",
  },
    editBtn: {
      background: "#2563eb",
      color: "white",
      border: "none",
      padding: "6px 10px",
      borderRadius: "8px",
      marginRight: "8px",
      cursor: "pointer",
    },

    deactivateBtn: {
      background: "#f59e0b",
      color: "white",
      border: "none",
      padding: "6px 10px",
      borderRadius: "8px",
      marginRight: "8px",
      cursor: "pointer",
    },

    reactivateBtn: {
      background: "#22c55e",
      color: "white",
      border: "none",
      padding: "6px 10px",
      borderRadius: "8px",
      marginRight: "8px",
      cursor: "pointer",
    },

};
