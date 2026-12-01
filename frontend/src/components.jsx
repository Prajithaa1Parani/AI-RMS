import { useEffect, useState } from "react";
import { api, label, ref, fmtDate } from "./api.js";

const TONES = {
  open: "blue", in_progress: "blue", resolved: "good", closed: "grey", rejected: "bad",
  needs_clarification: "warn", needs_review: "warn", pending_approval: "warn",
  low: "grey", medium: "blue", high: "warn", critical: "bad",
  // processing step results
  completed: "good", ok: "good", agreed: "good", grounded: "good", committed: "good",
  passed: "good", applied: "blue", skipped: "grey", chunked_and_summarised: "blue",
  resolved_by_majority: "warn", required: "warn", flagged: "warn", template_used: "warn",
  unverified: "warn", disagreed: "bad", failed: "bad", failed_safely: "bad", blocked: "bad",
  rejected_step: "bad", exhausted: "warn",
};

const NAMES = {
  open: "Assigned", in_progress: "In progress", needs_clarification: "Awaiting student reply",
  needs_review: "Under review", pending_approval: "Awaiting approval",
  completed: "Done", ok: "Within budget", grounded: "Checked", committed: "Saved",
  applied: "Applied", skipped: "Not needed", chunked_and_summarised: "Summarised",
  disagreed: "Models disagree", agreed: "Models agree", rejected_step: "Rejected",
  failed_safely: "Stopped safely", resolved_by_majority: "Settled by third model",
};

export function Chip({ value }) {
  if (!value) return <span className="chip">—</span>;
  return <span className={"chip " + (TONES[value] || "")}>{NAMES[value] || label(value)}</span>;
}

const STAGE_NAMES = {
  preprocessing: "Input check and safety scan",
  token_estimate: "Size and cost estimate",
  budget_check: "Budget check",
  context_management: "Long text handling",
  extraction: "Reading the complaint",
  injection_guard: "Suspicious instruction check",
  clarification: "Missing details check",
  verification: "Classification and cross-check",
  business_rules: "Policy rules",
  grounding_check: "Fact check of reply",
  response_draft: "Drafting the reply",
  database_write: "Saved to records",
  workflow: "Processing",
};

// Plain explanation of each step, shown when its log is opened.
const STAGE_HELP = {
  preprocessing: "Cleans the text and scans it for unsafe content (abuse, personal data) before any AI sees it.",
  token_estimate: "Counts the tokens in the complaint to estimate how much the AI call will cost.",
  budget_check: "Checks the estimated cost against the project and per-user budget limits.",
  context_management: "If the complaint is very long, splits it into chunks and summarises them so it fits the model.",
  extraction: "The AI reads the complaint and pulls out structured fields (category, priority, details).",
  injection_guard: "Looks for prompt-injection text such as 'ignore your instructions' and blocks it.",
  clarification: "Checks whether required details are missing and, if so, asks the student for them.",
  verification: "A second AI model classifies the complaint independently; the two results are compared.",
  business_rules: "Applies the university's fixed policy rules (routing, priority, deadlines) on top of the AI output.",
  grounding_check: "Confirms the drafted reply only states facts that come from the complaint and the rules.",
  response_draft: "The AI writes the reply that the student will see.",
  database_write: "Saves the final grievance and its processing record to the database.",
  workflow: "Overall processing of the submission.",
};

function EyeIcon({ open }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
      {open && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

const OUTCOME_TITLES = {
  saved: "Grievance registered",
  needs_clarification: "A few more details are needed",
  rejected: "Grievance not registered",
  failed: "Could not be processed right now",
};

const stepCall = (detail) => detail?.model || detail?.primary?.model || null;

/** Processing record: what the backend did for one submission, step by step. */
export function WorkflowSteps({ result }) {
  const [openStep, setOpenStep] = useState(null);
  if (!result) return null;
  const tone = { saved: "good", needs_clarification: "warn" }[result.outcome] || "bad";
  const steps = result.steps || [];
  return (
    <div>
      <div className={"banner " + tone}>
        <b>{OUTCOME_TITLES[result.outcome] || label(result.outcome)}{result.ticket_id ? " — " + ref(result.ticket_id) : ""}</b>
        {result.message}
      </div>
      <h4>Processing record</h4>
      <div className="table-wrap">
        <table className="steps">
          <thead><tr><th>#</th><th>Step</th><th>Result</th><th>Handled by</th><th>Time</th><th>Log</th></tr></thead>
          <tbody>
            {steps.map((s, i) => {
              const call = stepCall(s.detail);
              const isOpen = openStep === i;
              const name = STAGE_NAMES[s.stage] || label(s.stage);
              return [
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{name}</td>
                  <td><Chip value={s.status === "rejected" ? "rejected_step" : s.status} /></td>
                  <td className="mono">{call ? call.model_key + (call.fallback_used ? " (backup)" : "") : <span className="muted">System</span>}</td>
                  <td className="nowrap muted">{call?.latency_ms ? call.latency_ms + " ms" : "—"}</td>
                  <td>
                    <button type="button" className={"eye-btn" + (isOpen ? " on" : "")}
                      title={isOpen ? "Hide log" : "View log for this step"}
                      aria-label={(isOpen ? "Hide" : "View") + " log for " + name}
                      onClick={() => setOpenStep(isOpen ? null : i)}>
                      <EyeIcon open={isOpen} />
                    </button>
                  </td>
                </tr>,
                isOpen && (
                  <tr key={i + "-log"} className="step-log">
                    <td></td>
                    <td colSpan={5}>
                      <p className="small"><b>What this step does:</b> {STAGE_HELP[s.stage] || "—"}</p>
                      <pre>{JSON.stringify(s, null, 2)}</pre>
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      {result.usage && (
        <p className="muted small" style={{ marginTop: 8 }}>
          {result.usage.calls} AI calls · {result.usage.input_tokens + result.usage.output_tokens} tokens
          ({result.usage.input_tokens} in / {result.usage.output_tokens} out) · cost ${Number(result.usage.cost_usd).toFixed(5)} · run {result.run_id}
        </p>
      )}
    </div>
  );
}

export function TicketTable({ tickets, onOpen, showStudent }) {
  if (!tickets.length) return <p className="muted">No grievances to show.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Reference</th><th>Subject</th>{showStudent && <th>Student</th>}<th>Category</th>
            <th>Priority</th><th>Department</th><th>Status</th><th>Last updated</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => (
            <tr key={t.id} className="clickable" onClick={() => onOpen(t.id)}>
              <td className="ref">{ref(t.id)}</td>
              <td className="wide">{t.summary || "—"}{t.injection_flag ? <span className="chip bad tiny">flagged</span> : null}</td>
              {showStudent && <td>{t.student_name}</td>}
              <td>{label(t.category) || "—"}</td>
              <td><Chip value={t.priority} /></td>
              <td>{t.department_name || "—"}</td>
              <td><Chip value={t.status} /></td>
              <td className="nowrap">{fmtDate(t.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Verification({ v }) {
  if (!v) return null;
  const rows = ["category", "priority", "department", "recommended_action", "confidence"];
  const cols = [["Primary", v.primary], ["Verifier", v.verifier], ["Tie-break", v.tiebreak]].filter((c) => c[1]);
  return (
    <div>
      <h4>Cross-check between AI models <Chip value={v.result === "disagreed_unresolved" ? "disagreed" : v.result} /></h4>
      {v.simulated_disagreement && <p className="muted small">Disagreement was simulated from the Test lab.</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Field</th>{cols.map(([name, c]) => <th key={name}>{name}<br /><span className="mono muted">{c.model.model_key}</span></th>)}</tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f} className={v.differences && v.differences[f] ? "diff" : ""}>
                <td>{label(f)}</td>
                {cols.map(([name, c]) => <td key={name}>{String(c.output[f])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Full grievance page. What is shown and which buttons appear depends on the role. */
export function TicketDetail({ id, user, meta, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [answer, setAnswer] = useState("");
  const [review, setReview] = useState({});
  const [result, setResult] = useState(null);

  async function load() {
    try {
      const d = await api("/tickets/" + id);
      setData(d);
      setReply(d.ticket.staff_response || d.ticket.suggested_response || "");
      setReview({ category: d.ticket.category || "other", department: d.ticket.department || "student_welfare",
                  priority: d.ticket.priority || "medium" });
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, [id]);

  async function act(fn) {
    setBusy(true); setError("");
    try { await fn(); await load(); onChanged && onChanged(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (error && !data) return <div className="card"><div className="banner bad">{error}</div><button onClick={onClose}>Back</button></div>;
  if (!data) return <div className="card muted">Loading grievance…</div>;
  const t = data.ticket;
  const next = { open: ["in_progress"], in_progress: ["resolved"], resolved: ["closed", "in_progress"] }[t.status] || [];
  const canStaffAct = (user.role === "staff" || user.role === "admin") && next.length > 0;
  const canReview = user.role === "admin" && ["needs_review", "pending_approval"].includes(t.status);

  return (
    <div className="card">
      <div className="row between" style={{ marginTop: 0, alignItems: "flex-start" }}>
        <div>
          <span className="ref">{ref(t.id)}</span>
          <h2 style={{ marginTop: 2 }}>{t.summary || "Grievance"}</h2>
        </div>
        <div className="row" style={{ marginTop: 0, alignItems: "center" }}>
          <Chip value={t.status} />
          <button onClick={onClose}>← Back to list</button>
        </div>
      </div>
      {error && <div className="banner bad">{error}</div>}
      <div className="grid2">
        <div><span className="k">Category</span>{label(t.category) || "—"}</div>
        <div><span className="k">Priority</span><Chip value={t.priority} /></div>
        <div><span className="k">Department</span>{t.department_name || "Not assigned yet"}</div>
        <div><span className="k">Student</span>{t.student_name}</div>
        <div><span className="k">Submitted</span>{fmtDate(t.created_at)}</div>
        <div><span className="k">Last updated</span>{fmtDate(t.updated_at)}</div>
      </div>
      <h4>Complaint as submitted</h4>
      <p className="quote">{t.original_text}</p>
      {t.fields && <p className="muted small" style={{ marginTop: 8 }}>Details picked up: {Object.entries(t.fields).filter(([, v]) => v !== null).map(([k, v]) => `${label(k)}: ${v}`).join(" · ") || "none"}</p>}
      {t.clarifications?.length > 0 && (
        <><h4>Additional details provided</h4>{t.clarifications.map((c, i) => <p key={i} className="quote"><b>Q:</b> {c.question}<br /><b>A:</b> {c.answer}</p>)}</>
      )}

      {t.status === "needs_clarification" && user.role === "student" && (
        <div className="panel warn">
          <h4>Please answer the following to continue</h4>
          <ul>{t.pending_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
          <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer here" />
          <div className="row">
            <button className="primary" disabled={busy || answer.trim().length < 2}
              onClick={() => act(async () => {
                const r = await api(`/tickets/${t.id}/clarify`, { method: "POST", body: { answer } });
                setResult(r); setAnswer("");
              })}>{busy ? "Submitting…" : "Submit details"}</button>
          </div>
        </div>
      )}
      {result && <WorkflowSteps result={result} />}

      {t.staff_response && (<><h4>Response from {t.department_name || "the department"}</h4><p className="quote good">{t.staff_response}</p></>)}
      {t.unavailable_info?.length > 0 && (
        <p className="muted small">Not available in our records: {t.unavailable_info.join("; ")}</p>
      )}

      {user.role !== "student" && (
        <>
          {t.rule_notes?.length > 0 && (
            <div className="panel">
              <h4>Policy rule checks</h4>
              <ul>{t.rule_notes.map((n, i) => <li key={i}><b>{n.rule}</b> <Chip value={n.result === "ai_rejected" ? "rejected" : n.result} /> {n.message}</li>)}</ul>
              <p className="muted small">AI recommended action: {label(t.ai_recommended_action)}</p>
            </div>
          )}
          <Verification v={t.verification} />
        </>
      )}

      {canReview && (
        <div className="panel warn">
          <h4>Administrator decision required</h4>
          <div className="row">
            <label>Category
              <select value={review.category} onChange={(e) => setReview({ ...review, category: e.target.value, department: meta.category_departments[e.target.value][0] })}>
                {meta.categories.map((c) => <option key={c} value={c}>{label(c)}</option>)}
              </select>
            </label>
            <label>Department
              <select value={review.department} onChange={(e) => setReview({ ...review, department: e.target.value })}>
                {Object.entries(meta.departments).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
            </label>
            <label>Priority
              <select value={review.priority} onChange={(e) => setReview({ ...review, priority: e.target.value })}>
                {meta.priorities.map((p) => <option key={p} value={p}>{label(p)}</option>)}
              </select>
            </label>
          </div>
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => act(() => api(`/tickets/${t.id}/review`, { method: "POST", body: { decision: "approve", ...review } }))}>Approve and assign</button>
            <button className="danger" disabled={busy} onClick={() => act(() => api(`/tickets/${t.id}/review`, { method: "POST", body: { decision: "reject" } }))}>Reject grievance</button>
          </div>
        </div>
      )}

      {canStaffAct && (
        <div className="panel">
          <h4>Response to student {t.suggested_response && !t.staff_response && <span className="muted small" style={{ textTransform: "none", letterSpacing: 0 }}>— suggested draft, please review before sending</span>}</h4>
          <textarea rows={5} value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="row">
            {next.map((s) => (
              <button key={s} className="primary" disabled={busy}
                onClick={() => act(() => api(`/tickets/${t.id}/status`, { method: "POST", body: { status: s, response: reply } }))}>
                Mark as {label(s).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      <h4>Status history</h4>
      <ul className="history">
        {data.events.map((e) => (
          <li key={e.id}><span className="nowrap muted">{fmtDate(e.created_at)}</span> · <b>{e.actor}</b>: {e.from_status ? (NAMES[e.from_status] || label(e.from_status)) + " → " : ""}{NAMES[e.to_status] || label(e.to_status)} <span className="muted">{e.note}</span></li>
        ))}
      </ul>

      {data.audit && (
        <details style={{ marginTop: 12 }}>
          <summary>Audit trail ({data.audit.length} entries)</summary>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Stage</th><th>Result</th><th>Detail</th></tr></thead>
              <tbody>
                {data.audit.map((a) => (
                  <tr key={a.id}><td className="nowrap">{fmtDate(a.created_at)}</td><td>{STAGE_NAMES[a.stage] || label(a.stage)}</td><td>{label(a.status)}</td>
                    <td><details><summary>view</summary><pre>{JSON.stringify(a.detail, null, 2)}</pre></details></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
