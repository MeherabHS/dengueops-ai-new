// System architecture of DengueOps AI as an inline SVG. Colours come from the theme tokens, so the
// diagram follows light and dark mode. On narrow screens it scrolls sideways; the same content is
// listed in text below it for screen readers and small screens.

type BoxProps = { x: number; y: number; w: number; h: number; title: string; lines?: string[]; tone?: "plain" | "engine" | "human" | "store" };

const STROKE = { plain: "var(--border-strong)", engine: "var(--accent)", human: "var(--brand-coral)", store: "var(--border-strong)" } as const;

function Box({ x, y, w, h, title, lines = [], tone = "plain" }: BoxProps) {
  const top = y + h / 2 - (lines.length * 16) / 2 - 1;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} fill="var(--surface-elevated)" stroke={STROKE[tone]} strokeWidth={tone === "plain" || tone === "store" ? 1 : 1.6} />
      <text x={x + w / 2} y={top} textAnchor="middle" fontSize={14.5} fontWeight={600} fill="var(--text-primary)">{title}</text>
      {lines.map((line, i) => (
        <text key={line} x={x + w / 2} y={top + 18 + i * 16} textAnchor="middle" fontSize={12.5} fill="var(--text-secondary)">{line}</text>
      ))}
    </g>
  );
}

function Arrow({ d, label, lx, ly, anchor = "start" }: { d: string; label?: string; lx?: number; ly?: number; anchor?: "start" | "middle" | "end" }) {
  return (
    <g>
      <path d={d} fill="none" stroke="var(--text-muted)" strokeWidth={1.4} markerEnd="url(#arch-arrow)" />
      {label ? <text x={lx} y={ly} textAnchor={anchor} fontSize={12} fill="var(--text-secondary)">{label}</text> : null}
    </g>
  );
}

const PIPE = [
  { x: 240, title: "① Validation engine", lines: ["checks the upload against", "the dataset contract"] },
  { x: 456, title: "② Forecasting engine", lines: ["13 models forecast past", "weeks; significance tests"] },
  { x: 672, title: "③ AutoML search", lines: ["nested, seeded tuning", "→ a proposal only"] },
  { x: 888, title: "④ Forecast & monitoring", lines: ["one approved forecast,", "scored when actuals arrive"] },
];
const POLICIES = [
  { title: "Policy manifest", lines: ["one pinned hash", "covers every rule file"] },
  { title: "Dataset contract", lines: ["columns, horizon,", "lags, season length"] },
  { title: "Model registry", lines: ["13 candidate models", "and their defaults"] },
  { title: "Search policy", lines: ["ranges, budget, seed,", "nested test plan"] },
  { title: "Decision policy", lines: ["who approves; what", "is never allowed"] },
];

export default function ArchitectureDiagram() {
  return (
    <figure className="grid gap-3">
      <div className="overflow-x-auto rounded-xl">
        <svg viewBox="0 0 1130 640" className="h-auto w-full min-w-[860px]" role="img"
          aria-labelledby="arch-title arch-desc">
          <title id="arch-title">DengueOps AI system architecture</title>
          <desc id="arch-desc">Weekly case and climate CSV files are uploaded through the web app. A Python worker runs the validation engine, the forecasting engine and the AutoML search, all inside the governance engine, which reads versioned, fingerprinted policy files. Every result is written once to the evidence store. A person approves one model in the web app, which issues one forecast that is later monitored.</desc>
          <defs>
            <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill="var(--text-muted)" />
            </marker>
          </defs>

          {/* Inputs */}
          <text x={20} y={250} fontSize={12} fontWeight={600} fill="var(--text-secondary)">Inputs</text>
          <Box x={20} y={262} w={168} h={62} title="Weekly dengue cases" lines={["DGHS, Dhaka Division"]} />
          <Box x={20} y={336} w={168} h={62} title="Weekly climate" lines={["NASA POWER"]} />

          {/* Web app */}
          <rect x={210} y={16} width={905} height={118} rx={14} fill="var(--surface-muted)" stroke="var(--border-subtle)" />
          <text x={226} y={38} fontSize={13} fontWeight={600} fill="var(--text-primary)">Web app (Next.js)</text>
          <text x={1099} y={38} textAnchor="end" fontSize={12} fill="var(--text-secondary)">Overview · Forecasting · Evidence · Tuning · public forecast</text>
          <Box x={240} y={52} w={186} h={68} title="Upload and check" lines={["guided steps, plain messages"]} />
          <Box x={456} y={52} w={402} h={68} title="Evidence and tuning" lines={["model comparison, model cards, how each model was tuned"]} />
          <Box x={888} y={52} w={186} h={68} title="A person approves" lines={["one model → one forecast"]} tone="human" />

          {/* Governed zone */}
          <rect x={210} y={152} width={905} height={472} rx={16} fill="none" stroke="var(--accent)" strokeWidth={1.4} strokeDasharray="6 5" />

          {/* Worker */}
          <rect x={226} y={170} width={873} height={150} rx={12} fill="var(--surface-muted)" stroke="var(--border-subtle)" />
          <text x={456} y={190} fontSize={13} fontWeight={600} fill="var(--text-primary)">Python analytics worker</text>
          {PIPE.map((p) => <Box key={p.title} x={p.x} y={202} w={186} h={100} title={p.title} lines={p.lines} tone="engine" />)}

          {/* Evidence store */}
          <Box x={226} y={338} w={873} h={64} tone="store" title="Evidence store"
            lines={["every result is written once, fingerprinted (SHA-256) and re-verified before the web app shows or uses it"]} />

          {/* Governance */}
          <text x={240} y={438} fontSize={14} fontWeight={650} fill="var(--accent)">Governance engine</text>
          <text x={240} y={457} fontSize={12.5} fill="var(--text-secondary)">Every stage runs under versioned, fingerprinted rule files; anything missing or altered stops the system (fail-closed).</text>
          {POLICIES.map((p, i) => <Box key={p.title} x={240 + i * 170} y={472} w={154} h={74} title={p.title} lines={p.lines} />)}
          <text x={240} y={576} fontSize={12.5} fill="var(--text-secondary)">Rules change only through a new policy version in the repository. The app shows them but never edits them.</text>
          <text x={240} y={596} fontSize={12.5} fill="var(--text-secondary)">A scientific-basis registry records which methods are validated enough to support claims.</text>

          {/* Arrows */}
          <Arrow d="M104 262 V86 H236" label="CSV upload" lx={112} ly={170} />
          <Arrow d="M333 120 V198" label="starts a job" lx={340} ly={146} />
          <Arrow d="M426 252 H452" />
          <Arrow d="M642 252 H668" />
          <Arrow d="M981 120 V198" label="approved model" lx={988} ly={146} />
          {PIPE.map((p) => <Arrow key={p.x} d={`M${p.x + 93} 302 V334`} />)}
          <Arrow d="M1099 370 H1107 V138" />
          <text x={1093} y={332} textAnchor="end" fontSize={11.5} fill="var(--text-secondary)">verified reads ↑</text>
        </svg>
      </div>
      <figcaption className="text-sm text-secondary">
        Data enters through the web app, is checked, compared and tuned by the Python worker, and every result is stored once with a fingerprint.
        Everything inside the dashed line runs under the governance engine. Only a person turns the proposal into a forecast.
      </figcaption>
    </figure>
  );
}
