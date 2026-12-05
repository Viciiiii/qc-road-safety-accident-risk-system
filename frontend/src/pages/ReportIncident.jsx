import { useState } from "react";
import Card from "../components/ui/Card";
import Badge from "../components/ui/Badge";
import { useLanguage } from "../i18n/LanguageContext";
import { useIncidents } from "../incidents/IncidentsContext";
import { useRiskAreas } from "../api/useRiskAreas";
import { useFormOptions } from "../api/useFormOptions";
import { apiPost, API_BASE } from "../api/client";
import { finalPriorityMetrics, FINAL_HIGH_SHARE } from "../data/modelResults";

// Precision on High priority for 2025 corridor crashes (backend/models/priority_metadata.yaml ->
// final_priority_2025_corridors). Shown whenever a model says High, so it isn't taken as certain.
const MODELS = [
  { key: "random_forest", name: "Random Forest", precision: finalPriorityMetrics.randomForest.highPrecision },
  { key: "svm", name: "SVM", precision: finalPriorityMetrics.svm.highPrecision },
  { key: "naive_bayes", name: "Naive Bayes", precision: finalPriorityMetrics.naiveBayes.highPrecision },
];
const IMPACT_WORD = { High: "fatal", Medium: "injury", Low: "damage only" };

// Current local time in the format a datetime-local input expects (YYYY-MM-DDTHH:mm).
function nowForInput() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const fieldClass = "w-full text-sm bg-elevated border border-border rounded-lg px-3 py-2 mt-1";

function Results({ result }) {
  const labels = MODELS.map((m) => result.predictions[m.key].label);
  const allAgree = new Set(labels).size === 1;

  const lik = result.likelihood;
  return (
    <>
      <div className="text-[12px] bg-surface rounded-lg px-2.5 py-2 mb-2 leading-relaxed">
        <b className="text-ink">{result.corridor}</b>: crash likelihood <b className="text-ink">{lik.level}</b>
        {lik.monitored
          ? ` (#${lik.rank} of ${lik.corridors} corridors by number of crashes, ${lik.crashes.toLocaleString()} in the last 12 months)`
          : " (not one of the monitored corridors)"}
      </div>
      {MODELS.map((m, i) => {
        const p = result.predictions[m.key];
        return (
          <div key={m.key} className={`py-2.5 ${i < MODELS.length - 1 ? "border-b border-border" : ""}`}>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold w-[88px] flex-none">{m.name}</span>
              <Badge level={p.label} />
              <span className="text-xs text-muted">Impact: {IMPACT_WORD[p.impact]} predicted</span>
            </div>
            {p.probabilities && (
              <div className="text-[11px] text-muted mt-1 ml-[98px]">
                Fatal {p.probabilities.High}% · Injury {p.probabilities.Medium}% · Damage {p.probabilities.Low}%
                {p.high_cutoff != null && ` · predicts fatal from ${p.high_cutoff}%`}
              </div>
            )}
            {p.label === "High" && (
              <div className="text-[11px] text-muted mt-1 ml-[98px]">
                ⚠ When {m.name} said High on 2025 corridor crashes, the real priority was High ~{m.precision}% of the
                time (chance: {FINAL_HIGH_SHARE}%). Treat it as "check this first", not a certainty.
              </div>
            )}
          </div>
        );
      })}

      <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3 leading-relaxed">
        <b className="text-ink">{allAgree ? "All three models agree." : "The models disagree."}</b>{" "}
        {allAgree
          ? ""
          : "Random Forest, the best of the three at spotting fatal crashes, is saved as this incident's estimated priority. "}
        Saved to <b className="text-ink">Records</b>. Once an admin confirms what actually happened, it counts
        toward retraining and toward {result.corridor}'s priority ranking.
        <br />
        <br />
        <b className="text-ink">Priority = likelihood × impact.</b> Each model estimates the impact (fatal, injury or
        damage only) from the time, day/night, collision type, accident factor, vehicles and{" "}
        <b className="text-ink">{result.corridor}</b>'s crash history; the corridor's crash likelihood then sets the
        priority. Injury is High on a Most likely corridor, Medium on a Likely one, Low on an Unlikely one; damage
        only is Medium on a Most likely corridor, otherwise Low. Any fatal crash is High.
        {result.adjustments.length > 0 && (
          <>
            <br />
            <br />
            <b className="text-ink">Adjusted input:</b> {result.adjustments.join(" ")}
          </>
        )}
      </div>
    </>
  );
}

export default function ReportIncident() {
  const { t } = useLanguage();
  const { addIncident } = useIncidents();
  const { data: riskAreas, loading: areasLoading, error: areasError } = useRiskAreas();
  const { options, loading: optionsLoading, error: optionsError } = useFormOptions();

  const [corridor, setCorridor] = useState("");
  const [datetime, setDatetime] = useState("");
  const [weather, setWeather] = useState("");
  const [collisionType, setCollisionType] = useState("");
  const [accidentFactor, setAccidentFactor] = useState("");
  const [vehicleCounts, setVehicleCounts] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [result, setResult] = useState(null);

  const loading = areasLoading || optionsLoading;
  const loadError = areasError || optionsError;

  // Until the person touches a dropdown, it shows (and submits) its first option.
  const corridorOptions = riskAreas.map((r) => r.corridor);
  const selectedCorridor = corridor || corridorOptions[0];
  const selectedWeather = weather || options?.weather[0];
  const selectedCollision = collisionType || options?.collision_types[0].value;
  const selectedFactor = accidentFactor || options?.accident_factors[0].value;

  function handleVehicleChange(field, value) {
    const n = Math.max(0, parseInt(value, 10) || 0);
    setVehicleCounts((prev) => ({ ...prev, [field]: n }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");
    const vehicles = Object.fromEntries(options.vehicle_fields.map((f) => [f, vehicleCounts[f] ?? 0]));
    let res;
    try {
      res = await apiPost("/api/predict-incident", {
        incident_datetime: datetime,
        weather: selectedWeather,
        collision_type: selectedCollision,
        accident_factor: selectedFactor,
        vehicles,
        corridor: selectedCorridor,
      });
    } catch (err) {
      // Nothing is saved if the models couldn't be reached, so no incident gets logged without a priority.
      setSubmitError(`Couldn't get a prediction: ${err.message}. The incident was not saved.`);
      setSubmitting(false);
      return;
    }
    try {
      await addIncident({
        corridor: selectedCorridor,
        datetime,
        weather: selectedWeather,
        collisionType: selectedCollision,
        accidentFactor: selectedFactor,
        vehicles,
        // Each model's estimated impact; the server adds the corridor's likelihood and saves the priorities.
        rfImpact: res.predictions.random_forest.impact,  // Random Forest's is the "Estimated Priority"
        svmImpact: res.predictions.svm.impact,           // all three are kept so each can be checked
        nbImpact: res.predictions.naive_bayes.impact,    // against the confirmed outcome later
        rfFatalScore: res.predictions.random_forest.probabilities.High / 100,
      });
      setResult({ ...res, corridor: selectedCorridor });
      setDatetime("");
      setVehicleCounts({});
    } catch (err) {
      setSubmitError(`Couldn't save the incident: ${err.message}. Nothing was added to Records.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">{t("reportIncident_title")}</h1>
        <p className="text-sm text-muted mt-1">{t("reportIncident_subtitle")}</p>
      </div>

      {loading && <div className="text-sm text-muted text-center py-8">Loading form…</div>}

      {loadError && (
        <div className="text-sm text-high bg-high-bg rounded-lg px-3 py-2.5">
          Couldn't load the form from the server ({loadError}). Is the backend running at {API_BASE}?
        </div>
      )}

      {!loading && !loadError && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <Card>
            <div className="text-[15px] font-semibold mb-4">Incident details</div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <label className="block">
                <span className="text-xs text-muted">Corridor / street</span>
                <select value={selectedCorridor} onChange={(e) => setCorridor(e.target.value)} className={fieldClass}>
                  {corridorOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-muted">Date &amp; time</span>
                <input
                  type="datetime-local"
                  max={nowForInput()}
                  value={datetime}
                  onChange={(e) => setDatetime(e.target.value)}
                  required
                  className={fieldClass}
                />
              </label>

              <label className="block">
                <span className="text-xs text-muted">Weather</span>
                <select value={selectedWeather} onChange={(e) => setWeather(e.target.value)} className={fieldClass}>
                  {options.weather.map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-muted">Collision type</span>
                <select value={selectedCollision} onChange={(e) => setCollisionType(e.target.value)} className={fieldClass}>
                  {options.collision_types.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-muted">Accident factor</span>
                <select value={selectedFactor} onChange={(e) => setAccidentFactor(e.target.value)} className={fieldClass}>
                  {options.accident_factors.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </label>

              <div>
                <span className="text-xs text-muted">Vehicles involved (count)</span>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-1">
                  {options.vehicle_fields.map((field) => (
                    <label key={field} className="block">
                      <span className="text-[10.5px] text-muted block truncate" title={field}>{field}</span>
                      <input
                        type="number"
                        min="0"
                        max="50"
                        value={vehicleCounts[field] ?? 0}
                        onChange={(e) => handleVehicleChange(field, e.target.value)}
                        className="w-full text-sm bg-elevated border border-border rounded-lg px-2 py-1.5 mt-0.5"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {submitError && (
                <div className="text-[13px] text-high bg-high-bg rounded-lg px-3 py-2.5">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="bg-accent text-white text-sm font-semibold px-4 py-2.5 rounded-lg mt-2 self-start disabled:opacity-60"
              >
                {submitting ? "Predicting…" : "Log incident & get estimate"}
              </button>
            </form>
          </Card>

          <Card>
            <div className="text-[15px] font-semibold">Estimated priority</div>
            <div className="text-xs text-muted mb-4">
              Live predictions from the three trained models — compared side by side
            </div>

            {!result ? (
              <div className="text-sm text-muted py-6 text-center">
                Fill out the form and submit to see an estimate.
              </div>
            ) : (
              <Results result={result} />
            )}
          </Card>
        </div>
      )}
    </>
  );
}
