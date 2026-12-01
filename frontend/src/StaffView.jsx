import { useEffect, useState } from "react";
import { api, label } from "./api.js";
import { TicketDetail, TicketTable } from "./components.jsx";

export default function StaffView({ user, meta }) {
  const [tickets, setTickets] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState("");

  const load = () => api("/tickets").then((d) => setTickets(d.tickets)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  if (openId) {
    return <TicketDetail id={openId} user={user} meta={meta} onClose={() => { setOpenId(null); load(); }} onChanged={load} />;
  }
  const active = tickets.filter((t) => ["open", "in_progress"].includes(t.status));
  const done = tickets.filter((t) => !["open", "in_progress"].includes(t.status));
  const count = (s) => tickets.filter((t) => t.status === s).length;
  return (
    <div className="stack">
      {error && <div className="banner bad">{error}</div>}
      <div className="tiles">
        <div className="tile"><span className="k">New</span><b>{count("open")}</b></div>
        <div className="tile"><span className="k">In progress</span><b>{count("in_progress")}</b></div>
        <div className="tile"><span className="k">Resolved</span><b>{count("resolved")}</b></div>
        <div className="tile"><span className="k">Closed</span><b>{count("closed")}</b></div>
      </div>
      <div className="card">
        <div className="card-head"><h2>{label(user.department)} — pending ({active.length})</h2></div>
        <TicketTable tickets={active} onOpen={setOpenId} showStudent />
      </div>
      <div className="card">
        <div className="card-head"><h2>Completed ({done.length})</h2></div>
        <TicketTable tickets={done} onOpen={setOpenId} showStudent />
      </div>
    </div>
  );
}
