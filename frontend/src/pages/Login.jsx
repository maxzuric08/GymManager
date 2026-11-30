import { useState } from "react";
import { useNavigate } from "react-router-dom";
import FormField from "../components/FormField";
import Modal from "../components/Modal";
import { loginRequest } from "../services/api";

export default function Login() {
  const [role, setRole] = useState("admin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setMessage("");

    try {
      const result = await loginRequest({
        username,
        password,
        role,
      });

      localStorage.setItem("token", result.token);
      localStorage.setItem("user", JSON.stringify(result.user));
      localStorage.setItem("role", result.role);

      setMessage(`Bienvenido ${result.user.username} (${result.role})`);

      if (result.role === "admin") {
        navigate("/admin");
      } else if (result.role === "instructor") {
        navigate("/instructor");
      } else if (result.role === "user") {
        navigate("/user");
      }

      console.log("Respuesta backend:", result);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <img src="/logo.png" alt="GymManager" style={styles.logo} />

        <div style={styles.roles} role="group" aria-label="Tipo de acceso">
          <button
            type="button"
            onClick={() => setRole("admin")}
            aria-pressed={role === "admin"}
            style={role === "admin" ? styles.activeRole : styles.roleBtn}
          >
            Administrador
          </button>

          <button
            type="button"
            onClick={() => setRole("instructor")}
            aria-pressed={role === "instructor"}
            style={role === "instructor" ? styles.activeRole : styles.roleBtn}
          >
            Profesor
          </button>

          <button
            type="button"
            onClick={() => setRole("user")}
            aria-pressed={role === "user"}
            style={role === "user" ? styles.activeRole : styles.roleBtn}
          >
            Usuario
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <FormField id="login-username" label="Usuario" required help="Tiene que corresponder al tipo de acceso elegido arriba.">
            <input
              style={styles.input}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ingresa tu usuario"
              autoComplete="username"
              required
            />
          </FormField>

          <FormField id="login-password" label="Contraseña" required>
            <input
              type="password"
              style={styles.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Ingresa tu contraseña"
              autoComplete="current-password"
              required
            />
          </FormField>

          <button type="submit" style={styles.loginBtn}>
            Log In
          </button>
        </form>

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
      </div>
    </div>
  );
}

const styles = {
  container: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#eef2f7",
    padding: "16px",
    boxSizing: "border-box",
  },
  card: {
    width: "100%",
    maxWidth: "420px",
    boxSizing: "border-box",
    background: "white",
    padding: "2rem",
    borderRadius: "18px",
    boxShadow: "0 10px 30px rgba(0,0,0,0.12)",
    textAlign: "center",
  },
  logo: {
    width: "230px",
    maxWidth: "100%",
    marginBottom: "1rem",
  },
  roles: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    justifyContent: "center",
    marginBottom: "1rem",
  },
  roleBtn: {
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid #ccc",
    background: "white",
    cursor: "pointer",
  },
  activeRole: {
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid #0b5ed7",
    background: "#0b5ed7",
    color: "white",
    cursor: "pointer",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "0.6rem",
    textAlign: "left",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #ccc",
  },
  loginBtn: {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px",
    background: "#0b5ed7",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    marginTop: "0.5rem",
  },
  success: {
    marginTop: "1rem",
    color: "green",
    fontWeight: "bold",
  },
  error: {
    marginTop: "1rem",
    color: "red",
    fontWeight: "bold",
  },
};
