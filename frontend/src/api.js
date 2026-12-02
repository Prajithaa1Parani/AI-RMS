// Small helper around fetch. The backend URL can be set with VITE_API_URL when the
// frontend and backend are deployed on different addresses. No AI keys live here.
// Without VITE_API_URL the API is on the same server as the page. The page's own folder
// is used as the prefix, so it works at "/" (local, Vercel) and under a prefix such as
// ByteXL Nimbus "/proxy/5000/" -> "/proxy/5000/api/...".
const BASE = import.meta.env.VITE_API_URL || window.location.pathname.replace(/\/[^/]*$/, "");

export function getToken() {
  return localStorage.getItem("rms_token");
}

export function setToken(token) {
  if (token) localStorage.setItem("rms_token", token);
  else localStorage.removeItem("rms_token");
}

export async function api(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(BASE + "/api" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(getToken() ? { Authorization: "Bearer " + getToken() } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Check your connection and try again.");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    throw new Error("The server sent an unexpected reply (HTTP " + response.status + ").");
  }
  // Workflow results (even failed ones) carry an "outcome" and are shown as-is.
  if (!response.ok && !data.outcome) {
    const error = new Error(data.error || "Request failed (HTTP " + response.status + ").");
    error.status = response.status;
    throw error;
  }
  return data;
}

export const label = (text) =>
  (text || "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()).replace(/^It /, "IT ");

// Grievance reference number shown to users, e.g. GRV-00012.
export const ref = (id) => "GRV-" + String(id).padStart(5, "0");

// "2026-12-01 08:30:30" (UTC from the database) -> "01 Dec 2026, 14:00" in local time.
export function fmtDate(value) {
  if (!value) return "—";
  const d = new Date(String(value).replace(" ", "T") + (String(value).includes("Z") ? "" : "Z"));
  if (isNaN(d)) return value;
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
