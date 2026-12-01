import { useEffect, useState } from "react";
import { api, getToken, setToken, label } from "./api.js";
import StudentView from "./StudentView.jsx";
import StaffView from "./StaffView.jsx";
import AdminView from "./AdminView.jsx";

function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "", full_name: "" });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(""); setInfo(""); setBusy(true);
    try {
      if (mode === "register") {
        await api("/auth/register", { method: "POST", body: form });
        setInfo("Account created. You can log in now.");
        setMode("login");
      } else {
        const data = await api("/auth/login", { method: "POST", body: form });
        setToken(data.token);
        onLogin(data.user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <aside className="login-side">
        <div>
          <div className="mark">R</div>
          <h1>Student Grievance Redressal Portal</h1>
          <p>Raise a complaint about hostel, fees, examinations, IT services or campus facilities and track it until it is resolved.</p>
          <ul>
            <li>Every grievance gets a reference number and goes to the right department.</li>
            <li>You can see its status and the department's reply at any time.</li>
            <li>Refunds and sensitive cases are reviewed by an administrator.</li>
          </ul>
        </div>
        <span className="small" style={{ opacity: 0.6 }}>RMS · Grievance Management System</span>
      </aside>
      <main className="login-main">
        <form className="login" onSubmit={submit}>
          <h2>{mode === "login" ? "Sign in" : "Create a student account"}</h2>
          <p className="muted small">{mode === "login" ? "Use your portal username and password." : "Fill in your details to register."}</p>
          {mode === "register" && (
            <label>Full name<input value={form.full_name} onChange={set("full_name")} required /></label>
          )}
          <label>Username<input value={form.username} onChange={set("username")} required autoFocus /></label>
          <label>Password<input type="password" value={form.password} onChange={set("password")} required /></label>
          {error && <div className="banner bad">{error}</div>}
          {info && <div className="banner good">{info}</div>}
          <button className="primary" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
          <button type="button" className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "New student? Register here" : "Already registered? Sign in"}
          </button>
          <div className="demo">
            <b>Demo accounts</b>
            <div>Student: student1 / student123</div>
            <div>Department staff: hostel_staff, accounts_staff, exam_staff, it_staff / staff123</div>
            <div>Administrator: admin / admin123</div>
          </div>
        </form>
      </main>
    </div>
  );
}

const TITLES = { student: "My grievances", staff: "Department desk", admin: "Administration" };

export default function App() {
  const [user, setUser] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/meta").then(setMeta).catch(() => {});
    if (!getToken()) return setLoading(false);
    api("/me").then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  function logout() {
    setToken(null);
    setUser(null);
  }

  if (loading) return <div className="center muted">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="mark">R</div>
          <div>
            <div className="brand-name">Grievance Redressal Portal</div>
            <div className="brand-sub">RMS · Grievance Management System</div>
          </div>
        </div>
        <div className="who">
          <div style={{ textAlign: "right", lineHeight: 1.25 }}>
            <div>{user.full_name}</div>
            <div className="role small">{label(user.role)}{user.department ? " · " + label(user.department) : ""}</div>
          </div>
          <button onClick={logout}>Sign out</button>
        </div>
      </header>
      <div className="subbar">
        <div className="crumbs">Home / {TITLES[user.role]}</div>
        <div className="page-title">{TITLES[user.role]}</div>
      </div>
      <main>
        {user.role === "student" && <StudentView user={user} meta={meta} />}
        {user.role === "staff" && <StaffView user={user} meta={meta} />}
        {user.role === "admin" && <AdminView user={user} meta={meta} />}
      </main>
      <footer className="footer">Grievance Redressal Portal · RMS v1.0 · Complaints are classified with AI assistance and checked by staff.</footer>
    </div>
  );
}
