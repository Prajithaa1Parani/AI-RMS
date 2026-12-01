import { useEffect, useState } from "react";
import { api, ref } from "./api.js";
import { TicketDetail, TicketTable, WorkflowSteps } from "./components.jsx";

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

export default function StudentView({ user, meta }) {
  const [text, setText] = useState("");
  const [doc, setDoc] = useState({ name: "", text: "" });
  const [key, setKey] = useState(newKey());   // same key while the text is unchanged
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState("");
  const [tickets, setTickets] = useState([]);
  const [openId, setOpenId] = useState(null);

  const loadTickets = () => api("/tickets").then((d) => setTickets(d.tickets)).catch((e) => setError(e.message));
  useEffect(() => { loadTickets(); }, []);

  function changeText(value) {
    setText(value); setKey(newKey()); setEstimate(null);
  }

  function pickFile(e) {
    const file = e.target.files[0];
    if (!file) return setDoc({ name: "", text: "" });
    if (file.size > 200_000) return setError("The file is too large (limit 200 KB of text).");
    const reader = new FileReader();
    reader.onload = () => { setDoc({ name: file.name, text: String(reader.result) }); setKey(newKey()); setEstimate(null); };
    reader.readAsText(file);
  }

  const fullText = () => (doc.text ? text + "\n\nAttached document:\n" + doc.text : text);

  async function getEstimate() {
    setError("");
    try { setEstimate(await api("/estimate", { method: "POST", body: { text: fullText() } })); }
    catch (e) { setError(e.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const r = await api("/tickets", { method: "POST", body: { text, document_text: doc.text, idempotency_key: key } });
      setResult(r);
      if (r.ok) { setText(""); setDoc({ name: "", text: "" }); setKey(newKey()); }
      loadTickets();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (openId) {
    return <TicketDetail id={openId} user={user} meta={meta} onClose={() => { setOpenId(null); loadTickets(); }} onChanged={loadTickets} />;
  }

  const active = tickets.filter((t) => !["resolved", "closed", "rejected"].includes(t.status)).length;

  return (
    <div className="stack">
      <div className="cols">
        <form className="card" onSubmit={submit}>
          <div className="card-head"><h2>Raise a grievance</h2></div>
          <label>Describe your grievance
            <textarea rows={8} value={text} onChange={(e) => changeText(e.target.value)}
              placeholder="Example: The Wi-Fi in hostel block BH-4, room 212 has not worked since 20 November. I reported it to the warden on 22 November." />
          </label>
          <div className="row between">
            <label className="file" style={{ flex: "0 1 340px" }}>Supporting document (.txt, optional)
              <input type="file" accept=".txt,text/plain" onChange={pickFile} />
            </label>
            <span className="hint">{text.length} characters{doc.name ? " + " + doc.name : ""}</span>
          </div>
          {estimate && (
            <div className={"banner " + (estimate.too_large || estimate.minimum_cost_usd > estimate.budget.remaining_usd ? "bad" : "info")}>
              <b>Processing estimate</b>
              About {estimate.input_tokens} tokens · {estimate.llm_calls} AI calls · expected cost ${estimate.expected_cost_usd.toFixed(5)}
              {estimate.long_input && <> · long text: will be split into {estimate.chunks} parts and summarised</>}
              <br />Your remaining allowance today: ${estimate.budget.remaining_usd.toFixed(5)} of ${estimate.budget.limit_usd.toFixed(2)}
              {estimate.budget.economy_mode && " (economy mode: lower-cost models used first)"}
            </div>
          )}
          {error && <div className="banner bad">{error}</div>}
          <div className="row">
            <button className="primary" disabled={busy || text.trim().length < 15}>{busy ? "Submitting…" : "Submit grievance"}</button>
            <button type="button" className="link" disabled={busy || text.trim().length < 15} onClick={getEstimate}>Check processing estimate</button>
          </div>
        </form>

        <div className="stack">
          <div className="card guide">
            <div className="card-head"><h2>Before you submit</h2></div>
            <ol>
              <li>Say <b>where</b> and <b>when</b> the problem happened.</li>
              <li>Include any amount, receipt number or course code.</li>
              <li>One grievance per submission.</li>
              <li>If details are missing, we will ask you before assigning it.</li>
            </ol>
          </div>
          <div className="tiles">
            <div className="tile"><span className="k">Open</span><b>{active}</b></div>
            <div className="tile"><span className="k">Total filed</span><b>{tickets.length}</b></div>
          </div>
        </div>
      </div>

      {result && (
        <div className="card">
          <div className="card-head">
            <h2>Submission status</h2>
            {result.ticket_id && <button onClick={() => setOpenId(result.ticket_id)}>View {ref(result.ticket_id)}</button>}
          </div>
          <WorkflowSteps result={result} />
        </div>
      )}

      <div className="card">
        <div className="card-head"><h2>My grievances</h2></div>
        <TicketTable tickets={tickets} onOpen={setOpenId} />
      </div>
    </div>
  );
}
