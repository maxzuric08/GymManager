import { useState, useEffect } from "react";
import Modal from "../Modal";
import FormField from "../FormField";
import EmptyState from "../EmptyState";
import TablePagination from "../TablePagination";
import { useTablePagination } from "../../hooks/useTablePagination";
import { mapErrorToField } from "../../utils/fieldErrors";
import { getArgentinaDate, getArgentinaTimeShort, hasClassStarted } from "../../utils/argentinaTime";

const getClassDisplayStatus = (cls) => {
  const dateStr = cls.class_date ? cls.class_date.slice(0, 10) : null;
  const isPast = dateStr ? hasClassStarted(dateStr, cls.end_time || "23:59:00") : false;
  if (cls.status === "cancelled") return { label: "Cancelada", color: "#b91c1c", bg: "#fee2e2" };
  if (cls.status === "inactive")  return { label: "Inactiva",  color: "#64748b", bg: "#f1f5f9" };
  if (isPast)                     return { label: "Dictada",   color: "#854d0e", bg: "#fef9c3" };
  return { label: "Programada", color: "#166534", bg: "#dcfce7" };
};
import {
  getClassesRequest,
  createClassRequest,
  createRecurringClassesRequest,
  updateClassRequest,
  deleteClassRequest,
  reactivateClassRequest,
  getInstructorsRequest,
  getBranchesRequest,
  getClassStudentsRequest,
} from "../../services/api";

const WEEKDAYS = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
  { value: 0, label: "Domingo" },
];

const NEW_CLASS_OPTION = "__new_class__";
const DEMO_INSTANCE_SUFFIX = /\s+-\s+(?:historial|(?:lunes|martes|mi(?:é|e)rcoles|jueves|viernes|s(?:á|a)bado|domingo)(?:\s+siguiente(?:\s+\d+)?)?)$/i;

// Las instancias demo tienen sufijos para distinguir fechas e historial. Para
// programar una clase se presentan como un único tipo reutilizable.
const getClassTypeName = (className) => className?.trim().replace(DEMO_INSTANCE_SUFFIX, "") || "";

const formatShortDate = (dateStr) => new Date(`${dateStr}T12:00:00`).toLocaleDateString("es-AR", {
  weekday: "short", day: "numeric", month: "short", year: "numeric",
});

// Cada regla asocia un fragmento del mensaje del backend con el campo afectado.
const ERROR_FIELD_RULES = [
  [/premium/i, "is_premium"],
  [/instructor/i, "instructor_id"],
  [/sucursal/i, "branch_id"],
  [/capacidad/i, "capacity"],
  [/fecha/i, "class_date"],
  [/hora de t[eé]rmino|hora de fin|horario/i, "end_time"],
  [/nombre/i, "class_name"],
];

export default function ClassesPanel() {
  const [classes, setClasses] = useState([]);
  const [instructors, setInstructors] = useState([]);
  const [branches, setBranches] = useState([]);
  const [classNameMode, setClassNameMode] = useState("existing");
  const [fieldErrors, setFieldErrors] = useState({});
  const [recurring, setRecurring] = useState(false);
  const [weekdays, setWeekdays] = useState([]);
  const [endDate, setEndDate] = useState("");
  const [recurrenceResult, setRecurrenceResult] = useState(null);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingClass, setEditingClass] = useState(null);
  const [classToDelete, setClassToDelete] = useState(null);
  const [studentsModal, setStudentsModal] = useState(null);
  const [studentsData, setStudentsData] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    type: "error",
  });

  // La gestión diaria conserva todas las clases de hoy, incluso si ya terminaron,
  // pero no mezcla el historial de días anteriores. Ese historial se consulta
  // desde Asistencias.
  const visibleClasses = classes.filter((cls) => (
    String(cls.class_date || "").slice(0, 10) >= getArgentinaDate()
  ));
  const classesPagination = useTablePagination(visibleClasses);

  const showError = (message) => {
    setError("");
    setFeedbackModal({
      isOpen: true,
      title: "Error",
      message,
      type: "error",
    });
  };

  const openStudentsModal = async (cls) => {
    setStudentsModal(cls);
    setStudentsData([]);
    setLoadingStudents(true);
    try {
      const data = await getClassStudentsRequest(cls.class_id);
      setStudentsData(data.students || data);
    } catch (err) {
      showError(err.message);
      setStudentsModal(null);
    } finally {
      setLoadingStudents(false);
    }
  };

  const [formData, setFormData] = useState({
    instructor_id: "",
    branch_id: "",
    class_name: "",
    capacity: "",
    class_date: "",
    start_time: "",
    end_time: "",
    status: "active",
    is_premium: "false",
  });

  const fetchClasses = async () => {
    try {
      const data = await getClassesRequest();
      setClasses(data);
    } catch (err) {
      showError(err.message);
    }
  };

  const fetchInstructors = async () => {
    try {
      const data = await getInstructorsRequest();
      setInstructors(data);
    } catch (err) {
      console.log(err.message);
    }
  };

  const fetchBranches = async () => {
    try {
      setBranches(await getBranchesRequest());
    } catch (err) {
      showError(err.message);
    }
  };

  // La carga inicial se ejecuta una sola vez; los setters y los clientes API usados
  // por estos helpers son estables durante la vida del panel.
  useEffect(() => {
    fetchClasses();
    fetchInstructors();
    fetchBranches();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Actualiza un campo y limpia el error que tenía asociado.
  const setField = (name, value) => {
    setFormData((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => (current[name] ? { ...current, [name]: undefined } : current));
  };

  const handleInputChange = (e) => setField(e.target.name, e.target.value);

  const resetRecurrence = () => {
    setRecurring(false);
    setWeekdays([]);
    setEndDate("");
  };

  const toggleWeekday = (value) => {
    setWeekdays((current) => (current.includes(value) ? current.filter((day) => day !== value) : [...current, value]));
    setFieldErrors((current) => (current.weekdays ? { ...current, weekdays: undefined } : current));
  };

  const handleBranchChange = (e) => {
    setField("branch_id", e.target.value);
    setField("instructor_id", "");
  };

  const handleNewClass = () => {
    setEditingClass(null);
    setFieldErrors({});
    resetRecurrence();
    setClassNameMode("existing");
    setShowForm(true);

    setFormData({
      instructor_id: "",
      branch_id: "",
      class_name: "",
      capacity: "",
      class_date: "",
      start_time: "",
      end_time: "",
      status: "active",
      is_premium: "false",
    });
  };

  const handleEdit = (cls) => {
    setEditingClass(cls.class_id);
    setFieldErrors({});
    resetRecurrence();
    setClassNameMode("existing");
    setShowForm(true);

    setFormData({
      instructor_id: cls.instructor_id || "",
      branch_id: cls.branch_id || "",
      class_name: cls.class_name || "",
      capacity: cls.capacity || "",
      class_date: cls.class_date ? cls.class_date.slice(0, 10) : "",
      start_time: cls.start_time || "",
      end_time: cls.end_time || "",
      status: cls.status || "active",
      is_premium: cls.is_premium ? "true" : "false",
    });
  };

  const handleClassNameChange = (e) => {
    const value = e.target.value;
    setClassNameMode(value === NEW_CLASS_OPTION ? "new" : "existing");
    setField("class_name", value === NEW_CLASS_OPTION ? "" : value);
  };

  const confirmDeleteClass = async () => {
    if (!classToDelete) return;
    try {
      const data = await deleteClassRequest(classToDelete.class_id);
      setClassToDelete(null);
      fetchClasses();
      if (data.cancelled_bookings > 0) {
        setFeedbackModal({ isOpen: true, title: "Clase desactivada", message: data.message, type: "success" });
      }
    } catch (err) {
      showError(err.message);
    }
  };

  const handleReactivateClass = async (classId) => {
    try {
      const data = await reactivateClassRequest(classId);
      fetchClasses();
      setFeedbackModal({ isOpen: true, title: "Clase reactivada", message: data.message, type: "info" });
    } catch (err) {
      showError(err.message);
    }
  };

const handleSubmit = async (e) => {
  e.preventDefault();
  setFieldErrors({});

  const today = new Date();
  const todayStr = getArgentinaDate(today);
  const errors = {};

  if (!formData.branch_id) {
    errors.branch_id = "Debes seleccionar una sucursal";
  }

  if (!formData.instructor_id) {
    errors.instructor_id = "Debes seleccionar un instructor";
  }

  if (!formData.class_name.trim()) {
    errors.class_name = "Debes ingresar un nombre para la clase";
  }

  if (Number(formData.capacity) <= 0) {
    errors.capacity = "La capacidad debe ser mayor a 0";
  }

  if (!formData.class_date) {
    errors.class_date = "Debes seleccionar una fecha";
  } else if (formData.class_date < todayStr) {
    errors.class_date = "No puedes crear una clase en una fecha pasada";
  }

  if (!formData.start_time) {
    errors.start_time = "Debes completar la hora de inicio";
  }

  if (!formData.end_time) {
    errors.end_time = "Debes completar la hora de término";
  } else if (formData.start_time && formData.end_time <= formData.start_time) {
    errors.end_time = "La hora de término debe ser mayor a la hora de inicio";
  }

  if (
    formData.class_date === todayStr &&
    formData.start_time &&
    formData.start_time <= getArgentinaTimeShort(today)
  ) {
    errors.start_time = "No puedes crear una clase hoy en una hora que ya pasó";
  }

  if (recurring && !editingClass) {
    if (weekdays.length === 0) {
      errors.weekdays = "Elegí al menos un día de la semana";
    } else if (formData.class_date) {
      const startWeekday = new Date(`${formData.class_date}T00:00:00Z`).getUTCDay();
      if (!weekdays.includes(startWeekday)) {
        errors.class_date = "La fecha de inicio debe coincidir con uno de los días elegidos";
      }
    }
    if (!endDate) {
      errors.end_date = "Debes seleccionar la fecha de fin";
    } else if (formData.class_date && endDate < formData.class_date) {
      errors.end_date = "La fecha de fin no puede ser anterior a la de inicio";
    }
  }

  if (Object.keys(errors).length > 0) {
    setFieldErrors(errors);
    return;
  }

  const payload = {
    ...formData,
    instructor_id: formData.instructor_id
      ? Number(formData.instructor_id)
      : null,
    branch_id: formData.branch_id ? Number(formData.branch_id) : null,
    capacity: formData.capacity ? Number(formData.capacity) : 0,
    class_date: formData.class_date ? formData.class_date : null,
  };

  try {
    if (editingClass) {
      await updateClassRequest(editingClass, payload);
    } else if (recurring) {
      const result = await createRecurringClassesRequest({
        ...payload,
        frequency: "weekly",
        weekdays,
        end_date: endDate,
      });
      setRecurrenceResult({ message: result.message, created: result.created, conflicts: result.conflicts });
    } else {
      await createClassRequest(payload);
    }

    setShowForm(false);
    setEditingClass(null);
    resetRecurrence();
    fetchClasses();

    setFormData({
      instructor_id: "",
      branch_id: "",
      class_name: "",
      capacity: "",
      class_date: "",
      start_time: "",
      end_time: "",
      status: "active",
      is_premium: "false",
    });
    setClassNameMode("existing");
  } catch (err) {
    if (err.conflicts?.length) {
      setRecurrenceResult({ message: err.message, created: [], conflicts: err.conflicts });
      fetchClasses();
      return;
    }
    const field = mapErrorToField(err.message, ERROR_FIELD_RULES);
    if (field) {
      setFieldErrors({ [field]: err.message });
      return;
    }
    showError(err.message);
  }
};

  const eligibleInstructors = instructors.filter((instructor) => {
    const hasAvailability = instructor.available_from && instructor.available_to;
    const sameBranch = formData.branch_id && Number(instructor.branch_id) === Number(formData.branch_id);
    return instructor.status === "active" && hasAvailability && sameBranch;
  });
  const classNames = [...new Set(
    classes
      .map((gymClass) => getClassTypeName(gymClass.class_name))
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "es"));
  const getInstructorName = (instructorId) => {
    const instructor = instructors.find(
      (inst) => inst.instructor_id === instructorId
    );
    return instructor
      ? `${instructor.username} - ${instructor.specialty || "Sin especialidad"}`
      : `ID ${instructorId}`;
  };

  const formatDate = (dateString) => {
    if (!dateString) return "";
    // PostgreSQL entrega DATE como medianoche UTC. Se crea al mediodía local
    // para que al renderizarla en América no retroceda al día anterior.
    const date = new Date(`${String(dateString).slice(0, 10)}T12:00:00`);
    return date.toLocaleDateString("es-AR");
  };

  return (
    <div>
      <div style={styles.headerRow}>
        <h2>Gestión de Clases</h2>
        <button
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              setEditingClass(null);
            } else {
              handleNewClass();
            }
          }}
          style={styles.primaryBtn}
        >
          {showForm ? "Cancelar" : "+ Nueva Clase"}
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
          <h3>{editingClass ? "Editar Clase" : "Programar Nueva Clase"}</h3>

          <p style={styles.legend}>Los campos con <span aria-hidden="true" style={{ color: "#b91c1c" }}>*</span> son obligatorios.</p>

          <div style={styles.grid}>
            <FormField id="class-name" label="Clase" required help="Elegí una clase ya cargada o agregá una nueva." error={fieldErrors.class_name}>
              <select
                id="class-name"
                value={classNameMode === "new" ? NEW_CLASS_OPTION : getClassTypeName(formData.class_name)}
                onChange={handleClassNameChange}
                required
                style={styles.input}
              >
                <option value="">Seleccionar clase</option>
                {classNames.map((className) => (
                  <option key={className} value={className}>{className}</option>
                ))}
                <option value={NEW_CLASS_OPTION}>+ Agregar nueva clase</option>
              </select>
            </FormField>

            {classNameMode === "new" && (
              <FormField id="new-class-name" label="Nombre de la nueva clase" required help="Por ejemplo: Pilates, Boxeo." error={fieldErrors.class_name}>
                <input
                  name="class_name"
                  value={formData.class_name}
                  onChange={handleInputChange}
                  required
                  autoFocus
                  style={styles.input}
                />
              </FormField>
            )}

            <FormField id="class-capacity" label="Capacidad" required help="Cantidad máxima de alumnos. Debe ser mayor a 0." error={fieldErrors.capacity}>
              <input
                name="capacity"
                type="number"
                min="1"
                value={formData.capacity}
                onChange={handleInputChange}
                required
                style={styles.input}
              />
            </FormField>

            <FormField id="class-date" label={recurring && !editingClass ? "Fecha de inicio" : "Fecha"} required help={recurring && !editingClass ? "Debe coincidir con uno de los días elegidos y no puede ser pasada." : "No puede ser una fecha pasada."} error={fieldErrors.class_date}>
              <input
                name="class_date"
                type="date"
                value={formData.class_date}
                onChange={handleInputChange}
                required
                min={getArgentinaDate()}
                style={styles.input}
              />
            </FormField>

            <FormField id="class-start-time" label="Hora de inicio" required help="Si la clase es hoy, debe ser posterior a la hora actual." error={fieldErrors.start_time}>
              <input
                name="start_time"
                type="time"
                value={formData.start_time}
                onChange={handleInputChange}
                required
                style={styles.input}
              />
            </FormField>

            <FormField id="class-end-time" label="Hora de término" required help="Debe ser posterior a la hora de inicio." error={fieldErrors.end_time}>
              <input
                name="end_time"
                type="time"
                value={formData.end_time}
                onChange={handleInputChange}
                required
                style={styles.input}
              />
            </FormField>

            <FormField id="class-branch" label="Sucursal" required help="Al cambiarla se vuelve a elegir el instructor." error={fieldErrors.branch_id}>
              <select
                name="branch_id"
                value={formData.branch_id}
                onChange={handleBranchChange}
                required
                style={styles.input}
              >
                <option value="">Seleccionar sucursal</option>
                {branches.map((branch) => (
                  <option key={branch.branch_id} value={branch.branch_id}>
                    {branch.location}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="class-instructor" label="Instructor" required help="Solo se listan instructores activos de la sucursal, con su horario de disponibilidad." error={fieldErrors.instructor_id}>
              <select
                name="instructor_id"
                value={formData.instructor_id}
                onChange={handleInputChange}
                style={styles.input}
                required
                disabled={!formData.branch_id}
              >
                <option value="">
                  {!formData.branch_id ? "Primero selecciona una sucursal" : "Seleccionar instructor disponible"}
                </option>
                {eligibleInstructors.map((instructor) => (
                  <option key={instructor.instructor_id} value={instructor.instructor_id}>
                    {instructor.username} - {instructor.specialty || "Sin especialidad"} - {instructor.available_from.slice(0, 5)} a {instructor.available_to.slice(0, 5)}
                  </option>
                ))}
              </select>
            </FormField>

            {!editingClass && (
              <div style={styles.recurrenceBox}>
                <label style={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={recurring}
                    onChange={(e) => setRecurring(e.target.checked)}
                  />
                  Repetir semanalmente
                </label>

                {recurring && (
                  <>
                    <fieldset style={styles.fieldset} aria-describedby="class-weekdays-help">
                      <legend style={styles.legendLabel}>Días de la semana <span aria-hidden="true" style={{ color: "#b91c1c" }}>*</span></legend>
                      <div style={styles.weekdayRow}>
                        {WEEKDAYS.map((day) => (
                          <label key={day.value} style={styles.checkboxLabel}>
                            <input
                              type="checkbox"
                              checked={weekdays.includes(day.value)}
                              onChange={() => toggleWeekday(day.value)}
                            />
                            {day.label}
                          </label>
                        ))}
                      </div>
                      <small id="class-weekdays-help" style={{ color: "#64748b" }}>
                        Se crea una clase por cada día elegido entre la fecha de inicio y la de fin.
                      </small>
                      {fieldErrors.weekdays && <small role="alert" style={{ color: "#b91c1c", fontWeight: 600 }}>{fieldErrors.weekdays}</small>}
                    </fieldset>

                    <FormField id="class-end-date" label="Repetir hasta" required help="Último día del período (máximo 366 días y 60 clases)." error={fieldErrors.end_date}>
                      <input
                        type="date"
                        value={endDate}
                        min={formData.class_date || getArgentinaDate()}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          setFieldErrors((current) => (current.end_date ? { ...current, end_date: undefined } : current));
                        }}
                        style={styles.input}
                      />
                    </FormField>
                  </>
                )}
              </div>
            )}

            <FormField id="class-premium" label="Tipo de clase" help="Estándar: la pueden reservar todos los planes. Premium: solo los planes que incluyen clases premium (se valida al reservar)." error={fieldErrors.is_premium}>
              <select name="is_premium" value={formData.is_premium} onChange={handleInputChange} style={styles.input}>
                <option value="false">Estándar</option>
                <option value="true">Premium</option>
              </select>
            </FormField>

            <FormField id="class-status" label="Estado" help="Cancelada o inactiva ocultan la clase para nuevas reservas." error={fieldErrors.status}>
              <select
                name="status"
                value={formData.status}
                onChange={handleInputChange}
                style={styles.input}
              >
                <option value="active">Activa</option>
                <option value="cancelled">Cancelada</option>
                <option value="inactive">Inactiva</option>
              </select>
            </FormField>
          </div>

          <button
            type="submit"
            style={{ ...styles.primaryBtn, marginTop: "1rem" }}
          >
            {editingClass ? "Actualizar Clase" : recurring ? "Crear clases recurrentes" : "Guardar Clase"}
          </button>
        </form>
      )}

      {recurrenceResult && (
        <section style={styles.resultCard} role="status" aria-label="Resultado de la recurrencia">
          <div style={styles.resultHeader}>
            <strong>{recurrenceResult.message}</strong>
            <button type="button" onClick={() => setRecurrenceResult(null)} style={styles.closeBtn} aria-label="Cerrar resultado">✕</button>
          </div>
          {recurrenceResult.created.length > 0 && (
            <>
              <p style={styles.resultTitle}>Clases creadas ({recurrenceResult.created.length})</p>
              <ul style={styles.resultList}>
                {recurrenceResult.created.map((cls) => (
                  <li key={cls.class_id}>{formatShortDate(String(cls.class_date).slice(0, 10))} · {String(cls.start_time).slice(0, 5)} a {String(cls.end_time).slice(0, 5)}</li>
                ))}
              </ul>
            </>
          )}
          {recurrenceResult.conflicts.length > 0 && (
            <>
              <p style={{ ...styles.resultTitle, color: "#b91c1c" }}>No se crearon ({recurrenceResult.conflicts.length})</p>
              <ul style={styles.resultList}>
                {recurrenceResult.conflicts.map((conflict) => (
                  <li key={conflict.class_date}><strong>{formatShortDate(conflict.class_date)}:</strong> {conflict.error}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>ID</th>
            <th style={styles.th}>Clase</th>
            <th style={styles.th}>Instructor</th>
            <th style={styles.th}>Fecha</th>
            <th style={styles.th}>Horario</th>
            <th style={styles.th}>Cupos</th>
            <th style={styles.th}>Estado</th>
            <th style={styles.th}>Acciones</th>
          </tr>
        </thead>

        <tbody>
          {visibleClasses.length === 0 ? (
            <tr>
              <td colSpan="8" style={{ padding: "0.5rem" }}>
                <EmptyState
                  icon="🗓️"
                  title="No hay clases para hoy ni próximas"
                  description="Las clases de días anteriores se consultan desde Asistencias. Podés crear una nueva clase con el formulario de arriba."
                  inTable
                />
              </td>
            </tr>
          ) : (
            classesPagination.pageItems.map((cls) => (
              <tr key={cls.class_id}>
                <td style={styles.td}>{cls.class_id}</td>
                <td style={styles.td}>
                  {cls.class_name}
                  {cls.is_premium && <span style={styles.premiumBadge}>Premium</span>}
                </td>
                <td style={styles.td}>{getInstructorName(cls.instructor_id)}</td>
                <td style={styles.td}>{formatDate(cls.class_date)}</td>
                <td style={styles.td}>
                  {cls.start_time} - {cls.end_time}
                </td>
                <td style={styles.td}>{cls.capacity}</td>
                <td style={styles.td}>
                  {(() => {
                    const ds = getClassDisplayStatus(cls);
                    return <span style={{ background: ds.bg, color: ds.color, padding: "3px 10px", borderRadius: "20px", fontSize: "0.8rem", fontWeight: 700 }}>{ds.label}</span>;
                  })()}
                </td>
                <td style={styles.td}>
                  <button onClick={() => openStudentsModal(cls)} style={styles.studentsBtn}>Ver alumnos</button>
                  <button onClick={() => handleEdit(cls)} style={styles.editBtn}>Editar</button>
                  {cls.status === "inactive" ? (
                    <button onClick={() => handleReactivateClass(cls.class_id)} style={styles.reactivateBtn}>
                      Reactivar
                    </button>
                  ) : (
                    <button onClick={() => setClassToDelete(cls)} style={styles.deleteBtn}>
                      Desactivar
                    </button>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      <TablePagination pagination={classesPagination} itemLabel="clases" />
      {classToDelete && (
                    <div style={styles.modalOverlay}>
                      <div style={styles.modal}>
                        <h3 style={styles.modalTitle}>Eliminar clase</h3>
                        <p style={styles.modalText}>
                          ¿Seguro que quieres eliminar la clase de <strong>{classToDelete.class_name}</strong> del instructor <strong>{getInstructorName(classToDelete.instructor_id)}</strong>?
                        </p>
                        <p style={styles.modalText}>
                          Si la clase todavía no empezó, se cancelarán las reservas de los socios anotados y se les avisará por mail.
                        </p>

                        <div style={styles.modalActions}>
                          <button
                            onClick={() => setClassToDelete(null)}
                            style={styles.cancelBtn}
                          >
                            Cancelar
                          </button>

                          <button
                            onClick={confirmDeleteClass}
                            style={styles.confirmDeleteBtn}
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

      {studentsModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
              <div>
                <h3 style={styles.modalTitle}>{studentsModal.class_name}</h3>
                <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: "0.9rem" }}>
                  {formatDate(studentsModal.class_date)} · {studentsModal.start_time} - {studentsModal.end_time}
                </p>
              </div>
              <button onClick={() => setStudentsModal(null)} style={{ border: 0, background: "#e2e8f0", borderRadius: "6px", width: "32px", height: "32px", cursor: "pointer", fontSize: "1.1rem" }}>✕</button>
            </div>

            {loadingStudents ? (
              <p style={{ color: "#64748b", textAlign: "center", padding: "20px" }}>Cargando alumnos...</p>
            ) : studentsData.length === 0 ? (
              <p style={{ color: "#64748b", textAlign: "center", padding: "20px" }}>No hay alumnos anotados en esta clase.</p>
            ) : (
              <div style={{ display: "grid", gap: "8px", maxHeight: "400px", overflowY: "auto" }}>
                {studentsData.map((student) => (
                  <div key={student.booking_id || student.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", border: "1px solid #e2e8f0", borderRadius: "8px" }}>
                    <div>
                      <strong style={{ color: "#0f172a" }}>{student.first_name} {student.last_name}</strong>
                      <span style={{ color: "#64748b", fontSize: "0.82rem", marginLeft: "8px" }}>{student.username}</span>
                    </div>
                    <span style={{ color: "#94a3b8", fontSize: "0.82rem" }}>DNI {student.dni || "-"}</span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
              <button onClick={() => setStudentsModal(null)} style={{ padding: "8px 16px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "white", cursor: "pointer", fontWeight: 600 }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      <Modal
        isOpen={feedbackModal.isOpen}
        title={feedbackModal.title}
        message={feedbackModal.message}
        type={feedbackModal.type}
        confirmText="Aceptar"
        onConfirm={() => setFeedbackModal({ ...feedbackModal, isOpen: false })}
      />
    </div>
  );
}

const styles = {
  premiumBadge: { marginLeft: "8px", padding: "2px 8px", borderRadius: "999px", background: "#fef3c7", color: "#92400e", fontSize: "0.72rem", fontWeight: 700 },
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
    backgroundColor: "#198754",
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
    backgroundColor: "#198754",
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
  recurrenceBox: { gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: "12px", padding: "12px", border: "1px dashed #94a3b8", borderRadius: "8px", background: "#fff" },
  checkboxLabel: { display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.9rem", fontWeight: 600, color: "#1e293b" },
  fieldset: { border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "6px" },
  legendLabel: { fontSize: "0.85rem", fontWeight: 600, color: "#1e293b", padding: 0, marginBottom: "6px" },
  weekdayRow: { display: "flex", flexWrap: "wrap", gap: "6px 16px" },
  resultCard: { background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "12px 16px", marginBottom: "1rem" },
  resultHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" },
  resultTitle: { margin: "10px 0 4px", fontWeight: 700, fontSize: "0.9rem", color: "#166534" },
  resultList: { margin: 0, paddingLeft: "20px", fontSize: "0.88rem", lineHeight: 1.5, maxHeight: "160px", overflowY: "auto" },
  closeBtn: { border: 0, background: "#e2e8f0", borderRadius: "6px", width: "28px", height: "28px", cursor: "pointer" },
  legend: { margin: "0 0 12px", fontSize: "0.82rem", color: "#64748b" },
  input: {
    padding: "10px",
    borderRadius: "6px",
    border: "1px solid #ccc",
    width: "100%",
    boxSizing: "border-box",
  },
  studentsBtn: {
    background: "#0891b2",
    color: "white",
    border: "none",
    padding: "6px 10px",
    borderRadius: "8px",
    marginRight: "8px",
    cursor: "pointer",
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
  deleteBtn: {
    background: "#ef4444",
    color: "white",
    border: "none",
    padding: "6px 10px",
    borderRadius: "8px",
    cursor: "pointer",
  },
  reactivateBtn: {
    background: "#22c55e",
    color: "white",
    border: "none",
    padding: "6px 10px",
    borderRadius: "8px",
    cursor: "pointer",
  },
modalOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      width: "100%",
      height: "100%",
      backgroundColor: "rgba(0,0,0,0.45)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 999,
    },

    modal: {
      backgroundColor: "white",
      padding: "2rem",
      borderRadius: "16px",
      width: "420px",
      maxWidth: "90%",
      boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
    },

    modalTitle: {
      marginTop: 0,
      marginBottom: "1rem",
      fontSize: "1.4rem",
    },

    modalText: {
      marginBottom: "1.5rem",
      color: "#444",
    },

    modalActions: {
      display: "flex",
      justifyContent: "flex-end",
      gap: "10px",
    },

    cancelBtn: {
      padding: "10px 16px",
      border: "none",
      borderRadius: "8px",
      backgroundColor: "#94a3b8",
      color: "white",
      cursor: "pointer",
    },

    confirmDeleteBtn: {
      padding: "10px 16px",
      border: "none",
      borderRadius: "8px",
      backgroundColor: "#ef4444",
      color: "white",
      cursor: "pointer",
    },
};
