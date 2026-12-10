import type { Metadata } from "next";

/** TASK 69: the Feedback Center is a real public surface — real metadata. */
export const metadata: Metadata = {
title: "Feedback",
description:
"Send criticism, ideas, bug reports, and feature requests to the Ideaven team. Every submission is stored and read.",
alternates: { canonical: "/feedback" },
};

export default function FeedbackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
