import type {OperationalPreparednessRowViewModel} from "@/lib/dashboard-view-model";

/** Hospital planning indicators. Long explanations move to a compact note column; numbers read first. */
export default function OperationalPreparednessTable({rows}:{rows:OperationalPreparednessRowViewModel[]}){
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Current operational hospital preparedness</caption>
        <thead className="border-b border-border text-xs text-secondary">
          <tr>
            <th className="px-4 py-2.5 font-medium">Hospital</th>
            <th className="px-4 py-2.5 text-right font-medium">Bed capacity (official)</th>
            <th className="px-4 py-2.5 text-right font-medium">Planning indicator</th>
            <th className="px-4 py-2.5 font-medium">Note</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(row=>(
            <tr key={row.hospitalId} className="align-top">
              <th className="px-4 py-3 font-medium text-primary">{row.hospitalName}</th>
              <td className="px-4 py-3 text-right tabular-nums text-primary">{row.capacityReference.status==="available"?row.capacityReference.value:<span className="text-muted">Unknown</span>}</td>
              <td className="px-4 py-3 text-right tabular-nums text-primary">{row.preparednessMetric.status==="available"?`${row.preparednessMetric.value} ${row.preparednessMetric.unit.replaceAll("_", " ")}`:<span className="text-muted">Not available: required operational input missing</span>}</td>
              <td className="max-w-md px-4 py-3 text-xs text-secondary">{row.planningSuggestion??row.planningState.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-2.5 text-xs text-secondary">All hospitals are included. Current live availability: Not reported. Indicators are calculated from the forecast and official capacity references.</p>
    </div>
  );
}
