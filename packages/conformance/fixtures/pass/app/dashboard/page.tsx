import { CanvasProvider } from "@allshift/ui";
import { isThrowawayDemo, canvasPersistence } from "@allshift/platform/demo";
export default function Dashboard({ profile }: { profile: { is_demo: boolean; demo_persona: string | null } }) {
  const throwaway = isThrowawayDemo({ isDemo: profile.is_demo, demoPersona: profile.demo_persona });
  const { persist, savedSession } = canvasPersistence(throwaway, { blocks: [] });
  return <CanvasProvider persist={persist} savedSession={savedSession} />;
}
