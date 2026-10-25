-- Priority = likelihood x impact (see backend/app/priority.py).
-- Each new incident stores the corridor's likelihood when it was logged, each model's estimated impact
-- (High = fatal, Medium = injury, Low = damage only) and Random Forest's chance of a fatal crash; the
-- existing priority / svm_priority / nb_priority columns hold each model's resulting priority.
-- Incidents logged before this script keep priority_definition = 'severity' (their priority is the
-- impact itself, High = fatal), so nothing already saved is rewritten.
-- Safe to run more than once. Run AFTER 05, connected to qc_road_safety as postgres.

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS priority_definition VARCHAR(20) NOT NULL DEFAULT 'severity'
    CHECK (priority_definition IN ('severity', 'matrix'));
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS likelihood VARCHAR(15)
    CHECK (likelihood IN ('Most likely', 'Likely', 'Unlikely'));
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS rf_impact VARCHAR(10) CHECK (rf_impact IN ('High', 'Medium', 'Low'));
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS svm_impact VARCHAR(10) CHECK (svm_impact IN ('High', 'Medium', 'Low'));
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS nb_impact VARCHAR(10) CHECK (nb_impact IN ('High', 'Medium', 'Low'));
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS rf_fatal_score REAL CHECK (rf_fatal_score BETWEEN 0 AND 1);
