// Static figures the app shows that don't come from the API.
// modelMetrics and featureImportance are the real test results of the deployed models
// (backend/models/priority_metadata.yaml, written by backend/scripts/train_models.py).
// Trained on 2022-2023, settings and cutoffs chosen on 2024, tested once on all 35,504 crashes
// from 2025 (106 of them fatal). No SMOTE or other synthetic records: every model trains on the real crashes
// only (Random Forest and SVM use balanced class weights, Naive Bayes equal class priors).
// Corridor data and incidents come from the backend.

export const modelMetrics = {
  randomForest: { accuracy: 81.0, highPrecision: 16.1, highRecall: 48.1, flagged: 316, caught: 51, prAuc: 0.220, fatalCalledLow: 11 },
  svm: { accuracy: 81.9, highPrecision: 13.3, highRecall: 50.9, flagged: 406, caught: 54, prAuc: 0.124, fatalCalledLow: 12 },
  naiveBayes: { accuracy: 80.5, highPrecision: 6.1, highRecall: 13.2, flagged: 229, caught: 14, prAuc: 0.041, fatalCalledLow: 27 },
};
// The previous version of the models (48 inputs without location, settings from a random 80/20 split,
// cutoffs set to keep recall high), retrained on 2022-2023 and tested on the same 2025 crashes.
export const previousMetrics = {
  randomForest: { accuracy: 84.6, highPrecision: 12.4, highRecall: 58.5, flagged: 498, caught: 62, prAuc: 0.221 },
  svm: { accuracy: 75.7, highPrecision: 2.9, highRecall: 87.7, flagged: 3158, caught: 93, prAuc: 0.151 },
  naiveBayes: { accuracy: 64.9, highPrecision: 1.0, highRecall: 84.0, flagged: 8805, caught: 89, prAuc: 0.041 },
};
// Random Forest without the street-history inputs (same setting, same test): what location adds.
export const withoutHistory = { randomForest: { highPrecision: 9.7, highRecall: 60.4, prAuc: 0.153 } };
// The priority the app shows: likelihood x impact (backend/app/priority.py), on the 25,960 crashes on the
// 29 corridors in 2025 (each corridor's likelihood from its 2024 crash count). Same models as above.
// backend/models/priority_metadata.yaml -> final_priority_2025_corridors
export const finalPriorityMetrics = {
  randomForest: { highPrecision: 54.1, highRecall: 90.5, accuracy: 82.8, perMonth: 622 },
  svm: { highPrecision: 56.1, highRecall: 86.4, accuracy: 83.8, perMonth: 572 },
  naiveBayes: { highPrecision: 65.6, highRecall: 36.1, accuracy: 83.1, perMonth: 204 },
};
export const FINAL_TEST = { crashes: 25960, high: 4461, actualPerMonth: 372 };
export const FINAL_HIGH_SHARE = 17.2; // % of those crashes whose real priority was High
export const TEST_CRASHES = 35504;
export const TEST_FATAL = 106;
export const FATAL_BASE_RATE = 0.3; // % of 2025 crashes that were fatal (106 of 35,504)

export const featureImportance = [
  { feature: "Two-wheelers involved (count)", value: 8.6 },
  { feature: "Motorcycle (count)", value: 6.6 },
  { feature: "Motorcycle involved", value: 6.3 },
  { feature: "Car (count)", value: 4.7 },
  { feature: "Street's fatal rate at that hour", value: 4.5 },
];
export const STREET_HISTORY_IMPORTANCE = 16.8; // the four street-history inputs together
export const vehicleFields = [
  "Bike", "E-Bike", "E-Trike", "E-Scooter", "Motorcycle", "Tricycle",
  "Car", "PUJ", "Fx / Taxi", "Bus", "Van", "Truck", "Train",
];
