import type { PropsMap } from "@/types/project";

export function renderBatch3Design({ type, props, styles }: { type: string; props: PropsMap; styles: PropsMap }) {
  if (![
    "map", "marker", "map-circle", "rectangle", "polygon", "line-string", "feature-collection", "map-navigation",
    "barcode-scanner", "biometric-prompt", "gravity-sensor", "gyroscope-sensor", "hygrometer", "light-sensor",
    "magnetic-field-sensor", "near-field", "orientation-sensor", "pedometer", "pressure-sensor",
    "proximity-sensor", "sound-sensor", "temperature-sensor",
    "activity-starter", "arduino", "bluetooth-admin", "download", "network", "supabase-auth",
  ].includes(type)) return null;
  return (
    <div style={{ padding: 8, border: "1px dashed #c9cede", borderRadius: 8, fontSize: 12, color: "#5b6172" }}>
      {type}
    </div>
  );
}
