"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LossPoint } from "@/types/api";
import { axis, tooltipStyle } from "./theme";

export function LossChart({ points, totalSteps }: { points: LossPoint[]; totalSteps: number }) {
  return (
    <div className="h-72" role="img" aria-label="Training and test loss by step. Lower is better.">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="step" type="number" domain={[0, totalSteps]} tickCount={7} {...axis} />
          <YAxis domain={[0, "auto"]} {...axis} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(step) => `Step ${step}`} />
          <Legend iconType="plainline" />
          <Line
            dataKey="train_loss"
            name="Training loss"
            stroke="var(--color-series-1)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="eval_loss"
            name="Test loss"
            stroke="var(--color-series-2)"
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
