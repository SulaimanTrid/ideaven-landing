"use client";

import type { PropsMap } from "@/types/project";
import type { RuntimeNodeProps } from "./runtime-node";

export function Batch3RuntimeNode({
  node,
  props,
  styles,
  base,
  childNodes,
}: {
  node: RuntimeNodeProps["node"];
  props: PropsMap;
  styles?: PropsMap;
  base: React.CSSProperties;
  runtime?: RuntimeNodeProps["runtime"];
  emit?: RuntimeNodeProps["emit"];
  setProps?: RuntimeNodeProps["setProps"];
  childNodes?: React.ReactNode;
}) {
  const title = String(props.title ?? props.status ?? props.value ?? "");
  return (
    <div
      data-batch3={node.type}
      style={{ ...base, padding: 12, border: "1px solid #e3e6ee", borderRadius: 12, background: "#ffffff" }}
    >
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{node.type}</div>
      {title ? <div style={{ fontSize: 12, color: "#5b6172" }}>{title}</div> : null}
      {childNodes}
    </div>
  );
}
