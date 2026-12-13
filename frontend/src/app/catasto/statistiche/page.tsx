"use client";

import { Suspense } from "react";

import { StatisticheWorkspace } from "@/components/catasto/statistiche/statistiche-workspace";

export default function CatastoStatistichePage() {
  return (
    <Suspense fallback={null}>
      <StatisticheWorkspace />
    </Suspense>
  );
}
