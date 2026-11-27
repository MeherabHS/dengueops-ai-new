// Plain-language names for engine models and features. Identifiers stay in the evidence files;
// only the UI uses these labels.

const MODELS: Record<string, string> = {
  previous_period_naive: "Same as last week (baseline)",
  moving_average: "Recent average (baseline)",
  seasonal_naive: "Same week last year (baseline)",
  ridge_log1p: "Ridge regression",
  elastic_net_log1p: "Elastic net regression",
  poisson_glm: "Poisson regression",
  poisson_spline_additive: "Poisson spline model",
  negative_binomial_nb2: "Negative binomial regression",
  random_forest_log1p: "Random forest",
  extra_trees_log1p: "Extra trees",
  gradient_boosting_log1p: "Gradient boosting",
  hist_gradient_boosting_poisson: "Histogram gradient boosting",
  sarimax_harmonic: "Seasonal time-series model (SARIMAX)",
};

export function modelName(id: string | null | undefined): string {
  if (!id) return "—";
  const tuned = id.endsWith("__tuned");
  const base = tuned ? id.slice(0, -"__tuned".length) : id;
  const name = MODELS[base] ?? base.replaceAll("_", " ");
  return tuned ? `${name}, tuned` : name;
}

const VARIABLES: Record<string, string> = {
  target: "cases",
  rainfall_mm: "rainfall",
  avg_temp_c: "temperature",
  humidity_pct: "humidity",
};

function lagText(lag: number, unit = "week"): string {
  if (lag === 0) return `this ${unit}`;
  return `${lag} ${unit}${lag === 1 ? "" : "s"} earlier`;
}

export function featureName(id: string): string {
  let m = /^target_lag_(\d+)$/.exec(id);
  if (m) return `Cases ${lagText(Number(m[1]))}`;
  m = /^target_mean_(\d+)$/.exec(id);
  if (m) return `${m[1]}-week average of cases`;
  m = /^season_(sin|cos)_(\d+)$/.exec(id);
  if (m) return `Seasonal pattern ${m[2]} (${m[1] === "sin" ? "a" : "b"})`;
  m = /^(rainfall_mm|avg_temp_c|humidity_pct)_lag_(\d+)$/.exec(id);
  if (m) {
    const name = VARIABLES[m[1]];
    return `${name[0].toUpperCase()}${name.slice(1)} ${lagText(Number(m[2]))}`;
  }
  return VARIABLES[id] ? VARIABLES[id][0].toUpperCase() + VARIABLES[id].slice(1) : id.replaceAll("_", " ");
}

export const ROLE_LABEL: Record<string, string> = {
  naive_baseline: "Baseline",
  learned_model: "Statistical / machine learning",
  statistical_reference: "Time-series",
};

export const COMPLEXITY_LABEL = ["Baseline", "Linear", "Additive / time-series", "Tree ensemble"];
