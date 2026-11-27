import type { Metadata } from "next";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import EthicalPrinciples from "@/components/ethics/EthicalPrinciples";
import DataEthicsSection from "@/components/ethics/DataEthicsSection";
import SafetyBoundaries from "@/components/ethics/SafetyBoundaries";
import UserResponsibilities from "@/components/ethics/UserResponsibilities";

export const metadata: Metadata = {
  title: "Ethics",
  description: "How DengueOps AI protects people: aggregate data only, human approval of every forecast, and clear limits on use.",
};

const COMMITMENTS = [
  { title: "Aggregate data only", text: "Only weekly division-level counts are used. No patient records or personal data enter the system." },
  { title: "People decide", text: "The system recommends; a public-health officer approves every forecast, and each approval is recorded." },
  { title: "Honest uncertainty", text: "Every forecast shows its range and is checked against the real count when it is published." },
  { title: "Clear limits", text: "Forecasts are advisory and not clinical guidance. Demonstration data is always labelled." },
];

function Summary() {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {COMMITMENTS.map((item) => (
        <li key={item.title} className="card p-5">
          <p className="font-semibold text-primary">{item.title}</p>
          <p className="mt-2 text-sm text-secondary">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

export default function EthicsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Ethics" description="Our commitments in brief, with the detailed principles, data ethics, safety boundaries and user responsibilities in the other tabs." />
      <PageTabs label="Ethics sections" sections={[
        { id: "summary", label: "Summary", content: <Summary /> },
        { id: "principles", label: "Principles", content: <EthicalPrinciples /> },
        { id: "data", label: "Data ethics", content: <DataEthicsSection /> },
        { id: "safety", label: "Safety boundaries", content: <SafetyBoundaries /> },
        { id: "responsibilities", label: "Responsibilities", content: <UserResponsibilities /> },
      ]} />
    </div>
  );
}
