"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { UsageReport } from "@/types/api";
import { axis, tooltipStyle } from "./theme";

const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (date: unknown) => dayFormat.format(new Date(String(date)));

export function QuestionsChart({ daily }: { daily: UsageReport["daily"] }) {
  return (
    <div className="h-64" role="img" aria-label="Questions asked each day for the last 14 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={daily} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={formatDay} minTickGap={16} {...axis} />
          <YAxis allowDecimals={false} {...axis} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={formatDay} cursor={{ fill: "var(--color-canvas)" }} />
          <Bar
            dataKey="questions"
            name="Questions"
            fill="var(--color-series-1)"
            radius={[4, 4, 0, 0]}
            maxBarSize={32}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
