"""Priority = likelihood x impact: the corridor likelihood levels, the matrix and its fatal rule,
and how logged incidents store and check it."""
from collections import Counter

from sqlalchemy import text

from app.priority import MATRIX, final_priority

BASE = {"weather": "Fair (Night)", "collision_type": "Hit Pedestrian", "accident_factor": "Human Error",
        "vehicles": {"Motorcycle": 1}}


def ranking(client):
    return {c["corridor"]: c for c in client.get("/api/risk-areas").json()["corridors"]}


def test_likelihood_levels(admin_client, db, check):
    d = admin_client.get("/api/risk-areas").json()
    cs = d["corridors"]
    check(Counter(c["likelihood"] for c in cs) == {"Most likely": 10, "Likely": 10, "Unlikely": 9},
          "29 corridors: 10 Most likely, 10 Likely, 9 Unlikely")
    # Recount crashes per corridor with SQL, independently of ranking.py
    rows = db.execute(text("""SELECT corridor, SUM(damage + injury + fatal) AS n FROM corridor_monthly
                              WHERE month BETWEEN :a AND :b GROUP BY corridor"""),
                      {"a": d["window_start"], "b": d["data_through"]}).all()
    order = [c for c, _ in sorted(((c, int(n)) for c, n in rows), key=lambda t: (-t[1], t[0]))]
    want = {c: ("Most likely" if i < 10 else "Likely" if i < 20 else "Unlikely") for i, c in enumerate(order)}
    check(all(c["likelihood"] == want[c["corridor"]] for c in cs), "levels match an SQL recount of crash counts")
    check([c["corridor"] for c in sorted(cs, key=lambda c: c["likelihood_rank"])] == order, "likelihood_rank = rank by crash count")
    top = {c["corridor"] for c in cs if c["likelihood"] == "Most likely"}
    check({"Commonwealth Ave.", "EDSA"} <= top and "Gen. Luis St." not in top, f"busiest corridors are Most likely ({sorted(top)[:4]}...)")


def test_matrix(check):
    expected = {("Most likely", "Low"): "Medium", ("Most likely", "Medium"): "High", ("Most likely", "High"): "High",
                ("Likely", "Low"): "Low", ("Likely", "Medium"): "Medium", ("Likely", "High"): "High",
                ("Unlikely", "Low"): "Low", ("Unlikely", "Medium"): "Low", ("Unlikely", "High"): "High"}
    check(all(final_priority(l, i) == p for (l, i), p in expected.items()), "the 9 cells of the matrix")
    check(MATRIX[("Unlikely", "High")] == "Medium" and final_priority("Unlikely", "High") == "High",
          "fatal rule: a fatal crash on an Unlikely corridor is High (the matrix alone says Medium)")


def test_incidents_store_and_check_priority(admin_client, check):
    c = admin_client
    r = ranking(c)
    most = next(k for k, v in r.items() if v["likelihood"] == "Most likely")
    unlikely = next(k for k, v in r.items() if v["likelihood"] == "Unlikely")

    a = c.post("/api/incidents", json={**BASE, "corridor": most, "incident_datetime": "2026-09-01T21:00",
                                       "rf_impact": "Medium", "svm_impact": "Low", "nb_impact": "High",
                                       "rf_fatal_score": 0.31, "priority": "Low"}).json()
    check(a["priority_definition"] == "matrix" and a["likelihood"] == "Most likely", f"saved with {most}'s likelihood")
    check((a["priority"], a["svm_priority"], a["nb_priority"]) == ("High", "Medium", "High"),
          "server works out each model's priority (Most likely: injury -> High, damage -> Medium, fatal -> High)")
    check(a["rf_impact"] == "Medium" and abs(a["rf_fatal_score"] - 0.31) < 1e-6, "impact estimates and fatal score saved")
    check(a["actual_priority"] is None, "no actual priority until confirmed")

    b = c.post("/api/incidents", json={**BASE, "corridor": unlikely, "incident_datetime": "2026-09-02T10:00",
                                       "rf_impact": "Medium", "svm_impact": "High", "nb_impact": "Low"}).json()
    check((b["likelihood"], b["priority"], b["svm_priority"], b["nb_priority"]) == ("Unlikely", "Low", "High", "Low"),
          f"{unlikely} (Unlikely): injury -> Low, fatal -> High (fatal rule), damage -> Low")

    conf = c.post(f"/api/incidents/{a['id']}/confirm", json={"outcome": "Damage to Property"}).json()
    check(conf["actual_priority"] == "Medium", "confirmed damage-only on a Most likely corridor -> actual priority Medium")
    conf = c.post(f"/api/incidents/{b['id']}/confirm", json={"outcome": "Fatal"}).json()
    check(conf["actual_priority"] == "High", "confirmed fatal on an Unlikely corridor -> actual priority High")

    old = c.post("/api/incidents", json={**BASE, "corridor": most, "incident_datetime": "2026-09-03T10:00",
                                         "priority": "Medium"}).json()
    check(old["priority_definition"] == "severity" and old["priority"] == "Medium" and old["likelihood"] is None,
          "an older client sending only a priority is saved under the old rule")
    conf = c.post(f"/api/incidents/{old['id']}/confirm", json={"outcome": "Non Fatal Injury"}).json()
    check(conf["actual_priority"] == "Medium", "old rule: injury -> Medium regardless of the corridor")

    missing = c.post("/api/incidents", json={**BASE, "corridor": most, "incident_datetime": "2026-09-04T10:00"})
    check(missing.status_code == 422, "no estimate at all -> 422")
    bad = c.post("/api/incidents", json={**BASE, "corridor": most, "incident_datetime": "2026-09-04T10:00",
                                         "rf_impact": "Medium", "rf_fatal_score": 1.5})
    check(bad.status_code == 422, "fatal score outside 0-1 -> 422")
    check(ranking(c)[most]["severity_score"] == r[most]["severity_score"] + 1 + 3,
          "confirmed logs still count in the ranking as before (+1 damage, +3 injury)")
