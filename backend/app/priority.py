"""
How an incident's priority is decided: likelihood x impact.

  Likelihood - how often crashes happen on the corridor. The 29 corridors are ranked by their
               number of crashes over the ranking's 12-month window (MMDA data plus confirmed
               incidents): the top 10 are "Most likely", the next 10 "Likely", the rest "Unlikely".
               A street outside the 29 corridors has fewer crashes than any of them, so it counts
               as "Unlikely".
  Impact     - how serious the crash is: High = fatal, Medium = injury, Low = damage only.
               When a crash is reported this is the models' estimate; once an admin confirms
               the outcome it is the real one.

  Priority   - from the matrix below, with one extra rule: a fatal crash is always High.

                     Damage only   Injury    Fatal
      Most likely    Medium        High      High
      Likely         Low           Medium    High
      Unlikely       Low           Low       High   (the matrix alone would say Medium)
"""
LEVELS = ("Most likely", "Likely", "Unlikely")
MOST_LIKELY_SLOTS, LIKELY_SLOTS = 10, 10
OUTSIDE_CORRIDORS = "Unlikely"

IMPACT_OF_OUTCOME = {"Fatal": "High", "Non Fatal Injury": "Medium", "Damage to Property": "Low"}

MATRIX = {
    ("Most likely", "Low"): "Medium", ("Most likely", "Medium"): "High", ("Most likely", "High"): "High",
    ("Likely", "Low"): "Low",         ("Likely", "Medium"): "Medium",   ("Likely", "High"): "High",
    ("Unlikely", "Low"): "Low",       ("Unlikely", "Medium"): "Low",    ("Unlikely", "High"): "Medium",
}


def level_for_rank(rank: int) -> str:
    """Rank 1 = the corridor with the most crashes."""
    if rank <= MOST_LIKELY_SLOTS:
        return "Most likely"
    if rank <= MOST_LIKELY_SLOTS + LIKELY_SLOTS:
        return "Likely"
    return "Unlikely"


def final_priority(likelihood: str, impact: str) -> str:
    if impact == "High":            # extra rule: any fatal crash is High priority
        return "High"
    return MATRIX[(likelihood, impact)]


def actual_priority(definition: str, likelihood, confirmed_outcome):
    """The priority a confirmed incident really had, under the rule it was logged with."""
    impact = IMPACT_OF_OUTCOME.get(confirmed_outcome)
    if impact is None:
        return None
    if definition == "matrix" and likelihood in LEVELS:
        return final_priority(likelihood, impact)
    return impact                   # incidents logged before the matrix: High = fatal
