import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import Badge from "../components/ui/Badge";
import { useLanguage } from "../i18n/LanguageContext";
import { useAuth } from "../auth/AuthContext";
import { useIncidents } from "../incidents/IncidentsContext";
import { API_BASE } from "../api/client";
import { compareEstimate, SMALL_SAMPLE, tally } from "../incidents/estimateCheck";

// Lucide "check" and "x" icons. stroke="currentColor" makes them take the pill's text colour.
function CheckIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

const CHECK_STYLE = {
  correct: { label: "Correct", Icon: CheckIcon, cls: "bg-low-bg text-low" },
  under: { label: "Underestimated", Icon: XIcon, cls: "bg-high-bg text-high" },
  over: { label: "Overestimated", Icon: XIcon, cls: "bg-med-bg text-med" },
};

// Random Forest's estimated priority (the "Estimated Priority" column) vs the real priority once confirmed.
function EstimateCheck({ incident }) {
  const result = compareEstimate(incident.priority, incident.actualPriority);
  if (!result) return <span className="text-xs text-muted">—</span>;
  const { label, Icon, cls } = CHECK_STYLE[result];
  const why = incident.definition === "matrix" ? `${incident.confirmedOutcome} on a ${incident.likelihood} corridor` : incident.confirmedOutcome;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${cls}`}
      title={`Estimated ${incident.priority}, actual ${incident.actualPriority} (${why})`}
    >
      <Icon />
      {label}
    </span>
  );
}

// One line under the header: how often the estimate matched reality so far.
function EstimateSummary({ incidents }) {
  const t = tally(incidents, "priority");
  if (t.compared === 0) {
    return (
      <div className="text-xs text-muted mb-3">
        Once an admin confirms outcomes, this shows how often the estimated priority was right.
      </div>
    );
  }
  return (
    <div className="text-xs text-muted mb-3">
      <b className="text-ink">Estimate vs outcome:</b> the estimate matched {t.correct} of {t.compared} confirmed
      incident{t.compared === 1 ? "" : "s"} ({t.accuracy}%) · Underestimated {t.under} · Overestimated {t.over}
      {t.compared < SMALL_SAMPLE && <> · too few to judge the models yet</>}.{" "}
      <Link to="/analytics" className="text-accent">Compare all three models →</Link>
    </div>
  );
}

const IMPACT_WORD = { High: "Fatal", Medium: "Injury", Low: "Damage only" };

// The priority badge, with what it came from: estimated impact x the corridor's likelihood.
function PriorityCell({ incident }) {
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Badge level={incident.priority} />
      <span className="text-[11px] text-muted">
        {incident.definition === "matrix"
          ? `${IMPACT_WORD[incident.rfImpact] || "?"} · ${incident.likelihood}`
          : "older rule (fatal = High)"}
      </span>
    </div>
  );
}

const LEVEL = { High: 3, Medium: 2, Low: 1 };
// "Most urgent first": High before Medium before Low; within a level, the crashes Random Forest thinks
// most likely to be fatal come first, then the newest.
function byUrgency(a, b) {
  return (LEVEL[b.priority] - LEVEL[a.priority]) || ((b.rfFatalScore ?? -1) - (a.rfFatalScore ?? -1))
    || (new Date(b.datetime) - new Date(a.datetime));
}

const statusChoices = ["All statuses", "Pending review", "Confirmed", "Included in training"];
const OUTCOMES = ["Fatal", "Non Fatal Injury", "Damage to Property"];

function withinRange(iso, range) {
  if (range === "All logged") return true;
  const days = range === "Last 7 days" ? 7 : 30;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return new Date(iso) >= cutoff;
}

function formatDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

// Admin-only control: confirm the real outcome for a Pending-review incident.
// Once confirmed it becomes real, exportable training data (see exportConfirmed()).
function ConfirmOutcome({ incident, onConfirm, busy }) {
  const [outcome, setOutcome] = useState(OUTCOMES[0]);
  return (
    <div className="flex items-center gap-1.5">
      <select
        value={outcome}
        onChange={(e) => setOutcome(e.target.value)}
        className="text-xs bg-elevated border border-border rounded-lg px-2 py-1"
      >
        {OUTCOMES.map((o) => <option key={o}>{o}</option>)}
      </select>
      <button
        onClick={() => onConfirm(incident.id, outcome)}
        disabled={busy}
        className="text-xs font-medium text-accent bg-surface px-2 py-1 rounded-lg disabled:opacity-50"
      >
        Confirm
      </button>
    </div>
  );
}

function StatusCell({ incident, isAdmin, onConfirm, busy }) {
  if (incident.status === "Pending review" && isAdmin) {
    return <ConfirmOutcome incident={incident} onConfirm={onConfirm} busy={busy} />;
  }
  return (
    <div>
      <div className="text-xs text-muted">{incident.status}</div>
      {incident.confirmedOutcome && (
        <div className="text-[11px] text-muted mt-0.5">{incident.confirmedOutcome}</div>
      )}
    </div>
  );
}

export default function Records() {
  const { t } = useLanguage();
  const { session } = useAuth();
  const { incidents, loading, error, reload, confirmOutcome, exportConfirmed } = useIncidents();
  const isAdmin = session?.role === "admin";

  const [range, setRange] = useState("All logged");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  // Fetch fresh on every visit, so incidents logged on another computer show up.
  useEffect(() => {
    reload();
  }, [reload]);
  const [corridor, setCorridor] = useState("All corridors");
  const [status, setStatus] = useState("All statuses");
  const [priority, setPriority] = useState("All");
  const [order, setOrder] = useState("Newest first");

  const corridorChoices = useMemo(
    () => ["All corridors", ...new Set(incidents.map((r) => r.corridor))],
    [incidents]
  );

  const rows = useMemo(() => {
    return incidents
      .filter((r) => withinRange(r.datetime, range))
      .filter((r) => corridor === "All corridors" || r.corridor === corridor)
      .filter((r) => priority === "All" || r.priority === priority)
      .filter((r) => status === "All statuses" || r.status === status)
      .sort(order === "Most urgent first" ? byUrgency : (a, b) => new Date(b.datetime) - new Date(a.datetime));
  }, [incidents, range, corridor, priority, status, order]);

  const confirmedCount = incidents.filter((r) => r.status === "Confirmed").length;

  async function run(action) {
    setActionError("");
    setBusy(true);
    try {
      return await action();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    const n = await run(exportConfirmed);
    if (n === 0) setActionError("No confirmed incidents ready to export yet.");
  }

  const handleConfirm = (id, outcome) => run(() => confirmOutcome(id, outcome));

  return (
    <>
      <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">{t("records_title")}</h1>
          <p className="text-sm text-muted mt-1">{t("records_subtitle")}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 ml-auto">
          <select value={range} onChange={(e) => setRange(e.target.value)} className="text-sm bg-elevated border border-border rounded-lg px-3 py-2">
            <option>Last 7 days</option>
            <option>Last 30 days</option>
            <option>All logged</option>
          </select>
          <select value={corridor} onChange={(e) => setCorridor(e.target.value)} className="text-sm bg-elevated border border-border rounded-lg px-3 py-2">
            {corridorChoices.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="text-sm bg-elevated border border-border rounded-lg px-3 py-2">
            <option value="All">All priority levels</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="text-sm bg-elevated border border-border rounded-lg px-3 py-2">
            {statusChoices.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Sort" className="text-sm bg-elevated border border-border rounded-lg px-3 py-2">
            <option>Newest first</option>
            <option>Most urgent first</option>
          </select>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
          <div className="text-xs text-muted">
            Showing {rows.length} of {incidents.length} logged incidents
          </div>
          <div className="flex items-center gap-3">
            {isAdmin && (
              <button
                onClick={handleExport}
                disabled={busy}
                className="text-xs font-medium text-accent bg-surface px-2.5 py-1.5 rounded-lg disabled:opacity-50"
              >
                Export for retraining {confirmedCount > 0 ? `(${confirmedCount})` : ""}
              </button>
            )}
            <Link to="/report-incident" className="text-xs text-accent font-medium">+ Log new incident</Link>
          </div>
        </div>

        {(error || actionError) && (
          <div className="text-[13px] text-high bg-high-bg rounded-lg px-3 py-2.5 mb-3">
            {error ? `Couldn't load incidents from the server (${error}). Is the backend running at ${API_BASE}?` : actionError}
          </div>
        )}
        {loading && incidents.length === 0 && (
          <div className="text-sm text-muted text-center py-8">Loading incidents…</div>
        )}
        {!error && incidents.length > 0 && <EstimateSummary incidents={incidents} />}

        {/* Table: sm and up */}
        <table className="hidden sm:table w-full text-sm border-collapse">
          <thead>
            <tr>
              {["Date & Time", "Corridor", "Collision Type", "Estimated Priority", "Logged By", "Status", "Estimate vs outcome"].map((h) => (
                <th key={h} className="text-left font-medium text-muted text-xs pb-2.5 border-b border-border">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="py-3 border-b border-border last:border-0">{formatDateTime(r.datetime)}</td>
                <td className="py-3 border-b border-border last:border-0">{r.corridor}</td>
                <td className="py-3 border-b border-border last:border-0">{r.collisionType}</td>
                <td className="py-3 border-b border-border last:border-0"><PriorityCell incident={r} /></td>
                <td className="py-3 border-b border-border last:border-0">{r.loggedBy}</td>
                <td className="py-3 border-b border-border last:border-0">
                  <StatusCell incident={r} isAdmin={isAdmin} onConfirm={handleConfirm} busy={busy} />
                </td>
                <td className="py-3 border-b border-border last:border-0"><EstimateCheck incident={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Stacked cards: below sm */}
        <div className="sm:hidden flex flex-col gap-2">
          {rows.map((r) => (
            <div key={r.id} className="border border-border rounded-lg px-3 py-1">
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Date &amp; Time</span>
                <span>{formatDateTime(r.datetime)}</span>
              </div>
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Corridor</span>
                <span>{r.corridor}</span>
              </div>
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Collision Type</span>
                <span>{r.collisionType}</span>
              </div>
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Priority</span>
                <PriorityCell incident={r} />
              </div>
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Logged By</span>
                <span>{r.loggedBy}</span>
              </div>
              <div className="flex justify-between items-center py-2.5 border-b border-border">
                <span className="text-xs text-muted">Status</span>
                <StatusCell incident={r} isAdmin={isAdmin} onConfirm={handleConfirm} busy={busy} />
              </div>
              <div className="flex justify-between items-center py-2.5">
                <span className="text-xs text-muted">Estimate vs outcome</span>
                <EstimateCheck incident={r} />
              </div>
            </div>
          ))}
        </div>

        {!loading && !error && rows.length === 0 && (
          <div className="text-sm text-muted text-center py-8">No logged incidents match your filters.</div>
        )}

        <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3.5 leading-relaxed">
          Status flow: <b className="text-ink">Pending review</b> (just logged, real outcome unknown) →{" "}
          <b className="text-ink">Confirmed</b> (an admin recorded what actually happened; it now also counts toward
          its corridor's priority ranking) →{" "}
          <b className="text-ink">Included in training</b> (exported as CSV for the next retraining run).
          "Estimated Priority" is Random Forest's estimate at logging time: its estimated impact (fatal, injury or
          damage only) combined with the corridor's crash likelihood, and any fatal crash is High. "Estimate vs
          outcome" checks it against the priority from the confirmed outcome on the same corridor. Incidents logged
          before this rule keep the older one (fatal = High). "Most urgent first" lists High incidents first, the
          ones most likely to be fatal at the top.
        </div>
      </Card>
    </>
  );
}
