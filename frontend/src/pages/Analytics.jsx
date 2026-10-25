import { useEffect } from "react";
import { Link } from "react-router-dom";
import Card from "../components/ui/Card";
import {
  modelMetrics, previousMetrics, withoutHistory, featureImportance, TEST_CRASHES, TEST_FATAL, FATAL_BASE_RATE,
  STREET_HISTORY_IMPORTANCE, finalPriorityMetrics, FINAL_TEST, FINAL_HIGH_SHARE,
} from "../data/modelResults";
import { useLanguage } from "../i18n/LanguageContext";
import { useIncidents } from "../incidents/IncidentsContext";
import { MODELS as LIVE_MODELS, SMALL_SAMPLE, tally } from "../incidents/estimateCheck";

const models = [
  { key: "randomForest", label: "Random Forest" },
  { key: "svm", label: "SVM" },
  { key: "naiveBayes", label: "Naive Bayes" },
];

function MetricList({ rows, colorClass, max = 100, suffix = "%" }) {
  return (
    <div className="flex flex-col gap-3.5">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="flex justify-between text-sm mb-1.5">
            <span>{row.label}</span>
            <span>{row.value.toFixed(1)}{suffix}</span>
          </div>
          <div className="h-1.5 bg-surface rounded overflow-hidden">
            <div
              className={`h-full rounded ${colorClass}`}
              style={{ width: `${(row.value / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// Test-set accuracy of each model's priority (likelihood x impact), shown next to the live results.
const TEST_ACCURACY = {
  "Random Forest": finalPriorityMetrics.randomForest.accuracy,
  SVM: finalPriorityMetrics.svm.accuracy,
  "Naive Bayes": finalPriorityMetrics.naiveBayes.accuracy,
};

// Each model's estimates on incidents staff logged, checked against the outcome an admin confirmed.
// Unlike the cards above (the held-out test set), these are crashes the models had never seen.
function LiveResults() {
  const { incidents, error, reload } = useIncidents();
  useEffect(() => {
    reload();
  }, [reload]);

  const rows = LIVE_MODELS.map((m) => ({ ...m, ...tally(incidents, m.key) }));
  const confirmed = rows[0].compared; // every logged incident has a Random Forest estimate
  const cell = "py-2.5 pr-4 border-b border-border";

  return (
    <Card className="mb-6">
      <div className="text-[15px] font-semibold">Live results on logged incidents</div>
      <div className="text-xs text-muted mb-4">
        Each model's estimate when a crash was reported, checked against the outcome an admin later confirmed
      </div>

      {error && (
        <div className="text-[13px] text-high bg-high-bg rounded-lg px-3 py-2.5">Couldn't load incidents ({error}).</div>
      )}

      {!error && confirmed === 0 && (
        <div className="text-sm text-muted py-4">
          No confirmed incidents yet. Log crashes on <Link to="/report-incident" className="text-accent">Report Incident</Link>,
          then confirm their real outcome in <Link to="/records" className="text-accent">Records</Link>.
        </div>
      )}

      {!error && confirmed > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[560px]">
              <thead>
                <tr>
                  {["Model", "Matched", "Underestimated", "Overestimated", "Fatal crashes flagged High", "Test-set accuracy"].map((h) => (
                    <th key={h} className="text-left font-medium text-muted text-xs pb-2.5 pr-4 border-b border-border">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className={`${cell} font-medium`}>{r.name}</td>
                    <td className={cell}>
                      {r.compared ? <>{r.correct} of {r.compared} <span className="text-muted">({r.accuracy}%)</span></> : <span className="text-muted">—</span>}
                    </td>
                    <td className={cell}>{r.compared ? r.under : "—"}</td>
                    <td className={cell}>{r.compared ? r.over : "—"}</td>
                    <td className={cell}>{r.fatal ? `${r.fatalFlaggedHigh} of ${r.fatal}` : <span className="text-muted">no fatal crashes yet</span>}</td>
                    <td className={`${cell} text-muted`}>{TEST_ACCURACY[r.name]}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3.5 leading-relaxed">
            {confirmed < SMALL_SAMPLE ? (
              <>
                <b className="text-ink">Only {confirmed} confirmed incident{confirmed === 1 ? "" : "s"} so far — too few to judge the models.</b>{" "}
                The test-set results above remain the real evaluation; this table becomes meaningful after many real incidents.{" "}
              </>
            ) : null}
            Incidents logged before the model update keep the estimate the older models gave at the time.{" "}
            Underestimated means the model said a crash was less serious than it turned out (for example Low for a fatal
            crash) — the costlier mistake. SVM and Naive Bayes are compared only on incidents logged after their estimates
            started being saved.
          </div>
        </>
      )}
    </Card>
  );
}

const MATRIX_ROWS = [
  ["Most likely", "Medium", "High", "High"],
  ["Likely", "Low", "Medium", "High"],
  ["Unlikely", "Low", "Low", "High*"],
];

// The priority the app shows and saves: the corridor's crash likelihood x the crash's estimated impact.
function FinalPriority() {
  const cell = "py-2 pr-4 border-b border-border";
  const tone = { High: "text-high font-semibold", "High*": "text-high font-semibold", Medium: "text-med font-semibold", Low: "text-low font-semibold" };
  return (
    <Card className="mb-6">
      <div className="text-[15px] font-semibold">Priority = likelihood × impact</div>
      <div className="text-xs text-muted mb-4">How each incident's priority is decided</div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[300px]">
            <thead>
              <tr>
                {["Likelihood ↓  Impact →", "Damage only", "Injury", "Fatal"].map((h) => (
                  <th key={h} className="text-left font-medium text-muted text-xs pb-2 pr-4 border-b border-border">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map(([lik, ...cells]) => (
                <tr key={lik}>
                  <td className={`${cell} font-medium`}>{lik}</td>
                  {cells.map((c, i) => <td key={i} className={`${cell} ${tone[c]}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-[12.5px] text-muted leading-relaxed">
          <p className="mb-2">
            <b className="text-ink">Likelihood</b>: the 29 corridors ranked by number of crashes in the last 12 months;
            the top 10 are Most likely, the next 10 Likely, the rest Unlikely.
          </p>
          <p className="mb-2">
            <b className="text-ink">Impact</b>: each model's estimate of how serious the crash is (fatal, injury or
            damage only). Once an admin confirms the outcome, the real impact gives the real priority.
          </p>
          <p>*Any fatal crash is High; the matrix alone would make it Medium on an Unlikely corridor.</p>
        </div>
      </div>
    </Card>
  );
}

// Before/after the model update, on the same held-out test set.
function ModelUpdate() {
  const cell = "py-2.5 pr-4 border-b border-border";
  const change = (before, after) => {
    const d = Math.round((after - before) * 10) / 10;
    return <span className={d >= 0 ? "text-low" : "text-high"}>{d >= 0 ? "+" : ""}{d.toFixed(1)}</span>;
  };
  return (
    <Card className="mb-6">
      <div className="text-[15px] font-semibold">Model update: before vs after (per-crash impact)</div>
      <div className="text-xs text-muted mb-4">
        Both trained on 2022–2023 and tested on the same {TEST_CRASHES.toLocaleString()} crashes from 2025 ({TEST_FATAL} fatal).
        After = the same inputs for all three models, including each street's crash history, with settings and cutoffs
        chosen on 2024
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[680px]">
          <thead>
            <tr>
              {["Model", "Flagged High", "Fatal caught", "Precision (High)", "Recall (High)", "Ranking quality (PR-AUC)"].map((h) => (
                <th key={h} className="text-left font-medium text-muted text-xs pb-2.5 pr-4 border-b border-border">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {models.map((m) => {
              const b = previousMetrics[m.key];
              const a = modelMetrics[m.key];
              return (
                <tr key={m.key}>
                  <td className={`${cell} font-medium`}>{m.label}</td>
                  <td className={cell}>{b.flagged.toLocaleString()} → {a.flagged.toLocaleString()}</td>
                  <td className={cell}>{b.caught} → {a.caught} of {TEST_FATAL}</td>
                  <td className={cell}>{b.highPrecision.toFixed(1)}% → {a.highPrecision.toFixed(1)}% <span className="text-xs">({change(b.highPrecision, a.highPrecision)})</span></td>
                  <td className={cell}>{b.highRecall.toFixed(1)}% → {a.highRecall.toFixed(1)}% <span className="text-xs">({change(b.highRecall, a.highRecall)})</span></td>
                  <td className={cell}>{b.prAuc.toFixed(3)} → {a.prAuc.toFixed(3)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3.5 leading-relaxed">
        The new models raise far fewer false High alarms, so precision went up for all three. They also catch fewer
        fatal crashes: the old cutoffs were set to keep recall high whatever the cost in false alarms, while the new
        ones balance both (recall still weighted above precision). PR-AUC measures ranking quality without any
        cutoff: Random Forest clearly improved, SVM dropped slightly and Naive Bayes stayed about the same. Settings
        and cutoffs were chosen on 2024 only; 2025 was used once, for these numbers.
      </div>
    </Card>
  );
}

// The model's estimate of a crash's impact on its own (High = fatal), before likelihood is applied.
function PerCrashImpact() {
  const cell = "py-2.5 pr-4 border-b border-border";
  return (
    <Card className="mb-6">
      <div className="text-[15px] font-semibold">Per-crash impact: predicting fatal crashes</div>
      <div className="text-xs text-muted mb-4">
        How well each model estimates a crash's impact on its own, before the corridor's likelihood is applied. Here
        High means fatal. Tested on all {TEST_CRASHES.toLocaleString()} crashes from 2025 ({TEST_FATAL} fatal)
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[620px]">
          <thead>
            <tr>
              {["Model", "Accuracy", "Precision (fatal)", "Recall (fatal)", "PR-AUC", "Fatal called Low"].map((h) => (
                <th key={h} className="text-left font-medium text-muted text-xs pb-2.5 pr-4 border-b border-border">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {models.map((m) => {
              const a = modelMetrics[m.key];
              return (
                <tr key={m.key}>
                  <td className={`${cell} font-medium`}>{m.label}</td>
                  <td className={cell}>{a.accuracy.toFixed(1)}%</td>
                  <td className={cell}>{a.highPrecision.toFixed(1)}%</td>
                  <td className={cell}>{a.highRecall.toFixed(1)}%</td>
                  <td className={cell}>{a.prAuc.toFixed(3)}</td>
                  <td className={cell}>{a.fatalCalledLow} of {TEST_FATAL}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3.5 leading-relaxed">
        Only {FATAL_BASE_RATE}% of crashes in 2025 were fatal, so a random guess would be right {FATAL_BASE_RATE}% of the
        time. Random Forest's {modelMetrics.randomForest.highPrecision}% is about{" "}
        {Math.round(modelMetrics.randomForest.highPrecision / FATAL_BASE_RATE)}× better than chance. It can't go much
        higher because the records don't hold speed, helmet use, victim age or response time. These are the same models
        as in the charts above; the charts are higher because High there also covers injury crashes on busy corridors.
      </div>
    </Card>
  );
}

export default function Analytics() {
  const { t } = useLanguage();
  const rowsOf = (field) => models.map((m) => ({ label: m.label, value: finalPriorityMetrics[m.key][field] }));
  const featureRows = featureImportance.map((f) => ({ label: f.feature, value: f.value }));
  const rf = finalPriorityMetrics.randomForest;
  const svm = finalPriorityMetrics.svm;
  const nb = finalPriorityMetrics.naiveBayes;

  return (
    <>
      <div className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight">{t("analytics_title")}</h1>
        <p className="text-sm text-muted mt-1">{t("analytics_subtitle")}</p>
      </div>

      <FinalPriority />

      <div className="text-[15px] font-semibold mb-1">How well each model's priority matched the real priority</div>
      <div className="text-xs text-muted mb-3.5">
        Trained on 2022–2023, tested on the {FINAL_TEST.crashes.toLocaleString()} crashes on the 29 corridors in 2025.
        Each corridor's likelihood came from its 2024 crash count, so nothing from 2025 was used to set it
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 mb-3.5">
        <Card>
          <div className="text-[15px] font-semibold">Overall accuracy</div>
          <div className="text-xs text-muted mb-4">% of crashes given the right priority</div>
          <MetricList rows={rowsOf("accuracy")} colorClass="bg-accent" />
        </Card>
        <Card>
          <div className="text-[15px] font-semibold">Precision on High priority</div>
          <div className="text-xs text-muted mb-4">Of everything flagged High, % actually High</div>
          <MetricList rows={rowsOf("highPrecision")} colorClass="bg-high" />
        </Card>
        <Card>
          <div className="text-[15px] font-semibold">Recall on High priority</div>
          <div className="text-xs text-muted mb-4">Of all actual High-priority crashes, % caught</div>
          <MetricList rows={rowsOf("highRecall")} colorClass="bg-low" />
        </Card>
      </div>
      <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mb-6 leading-relaxed">
        {FINAL_HIGH_SHARE}% of corridor crashes were really High (about {FINAL_TEST.actualPerMonth} a month), so
        flagging High at random would be right {FINAL_HIGH_SHARE}% of the time. Random Forest is the most balanced:{" "}
        {rf.highPrecision}% of its High flags were right and it caught {rf.highRecall}% of High crashes, flagging about{" "}
        {rf.perMonth} a month. SVM catches the most ({svm.highRecall}%) but flags about {svm.perMonth} a month, so more of
        its alarms are false. Naive Bayes is fairly precise ({nb.highPrecision}%) but misses about two-thirds of High
        crashes. Every fatal crash is High under the matrix.
      </div>

      <PerCrashImpact />

      <ModelUpdate />

      <LiveResults />

      <Card>
        <div className="text-[15px] font-semibold">Feature importance (Random Forest)</div>
        <div className="text-xs text-muted mb-4">Which inputs the model relies on most</div>
        <MetricList rows={featureRows} colorClass="bg-accent" max={featureRows[0].value} />
        <div className="text-[11.5px] text-muted bg-surface rounded-lg px-2.5 py-2 mt-3.5 leading-relaxed">
          Street history (how often crashes on the street, and on it at that hour, were fatal in 2022–2023) is{" "}
          {STREET_HISTORY_IMPORTANCE}% of the model's importance across its four inputs, yet it matters: without it,
          Random Forest's precision on fatal crashes drops from {modelMetrics.randomForest.highPrecision.toFixed(1)}% to{" "}
          {withoutHistory.randomForest.highPrecision.toFixed(1)}% and its PR-AUC from{" "}
          {modelMetrics.randomForest.prAuc.toFixed(3)} to {withoutHistory.randomForest.prAuc.toFixed(3)}.
        </div>
      </Card>
    </>
  );
}
