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

/** What each model is, in one plain sentence. */
export const MODEL_DESCRIPTION: Record<string, string> = {
  previous_period_naive: "Repeats the latest reported count. The simplest possible forecast; every useful model must beat it.",
  moving_average: "Averages the last few reported weeks.",
  seasonal_naive: "Uses the count from the same week one year earlier.",
  ridge_log1p: "A linear model on log-scaled counts with a penalty that keeps coefficients small and stable.",
  elastic_net_log1p: "A linear model that can also switch off unhelpful inputs entirely (a mix of ridge and lasso penalties).",
  poisson_glm: "A classic count-data regression: expected cases grow multiplicatively with each input.",
  poisson_spline_additive: "A Poisson model where each input can bend smoothly (splines), capturing simple non-linear effects.",
  negative_binomial_nb2: "A count model like Poisson regression that also allows extra week-to-week variability (overdispersion).",
  random_forest_log1p: "Many decision trees, each trained on a random sample, averaged together.",
  extra_trees_log1p: "Like a random forest but with more randomly chosen splits, which often reduces overfitting.",
  gradient_boosting_log1p: "Builds small decision trees one after another, each correcting the errors of the previous ones.",
  hist_gradient_boosting_poisson: "A fast gradient-boosting variant that bins inputs and predicts counts directly (Poisson loss).",
  sarimax_harmonic: "A classical time-series model: recent ups and downs plus a smooth yearly seasonal wave.",
};

/** Plain meaning of each hyperparameter. */
export const PARAM_INFO: Record<string, { label: string; meaning: string }> = {
  alpha: { label: "Regularization strength", meaning: "Higher values keep the model simpler and less sensitive to noise; too high and it misses real patterns." },
  l1_ratio: { label: "Lasso share", meaning: "How much of the penalty can switch inputs off entirely (1 = all lasso, 0 = all ridge)." },
  max_depth: { label: "Maximum tree depth", meaning: "How many questions each tree may ask. Deeper trees capture more detail but can memorize noise." },
  min_samples_leaf: { label: "Minimum weeks per leaf", meaning: "Each final tree branch must cover at least this many weeks, which smooths predictions." },
  max_features: { label: "Share of inputs per split", meaning: "Fraction of inputs each split may consider; lower values make trees more varied." },
  learning_rate: { label: "Learning rate", meaning: "How much each new tree corrects the previous ones. Smaller is more careful but needs more trees." },
  n_estimators: { label: "Number of trees", meaning: "How many trees are combined." },
  subsample: { label: "Weeks sampled per tree", meaning: "Fraction of training weeks each tree sees; below 1 adds healthy randomness." },
  max_leaf_nodes: { label: "Maximum leaves per tree", meaning: "Caps how many final branches each tree may have." },
  l2_regularization: { label: "Leaf smoothing (L2)", meaning: "Shrinks extreme leaf values toward zero." },
  spline_n_knots: { label: "Spline knots", meaning: "How many bend points each input's curve may have." },
  order: { label: "ARMA order (p, d, q)", meaning: "How many recent weeks and recent errors the time-series model uses." },
  fourier_order: { label: "Seasonal harmonics", meaning: "How detailed the yearly seasonal wave is (more harmonics allow sharper seasonal peaks)." },
};

export function paramLabel(name: string): string {
  return PARAM_INFO[name]?.label ?? name.replaceAll("_", " ");
}

export function formatParamValue(value: unknown): string {
  if (Array.isArray(value)) return `(${value.join(", ")})`;
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toPrecision(3).replace(/\.?0+$/, "");
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

export function formatRange(spec: { distribution: string; low?: number; high?: number; values?: unknown[] }): string {
  if (spec.distribution === "choice") return (spec.values ?? []).map(formatParamValue).join(" · ");
  const scale = spec.distribution === "log_uniform" ? " (log scale)" : spec.distribution === "int_uniform" ? " (whole numbers)" : "";
  return `${formatParamValue(spec.low)} to ${formatParamValue(spec.high)}${scale}`;
}
