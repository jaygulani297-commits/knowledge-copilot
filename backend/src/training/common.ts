import type { Preset, TrainingSettings } from "@contract";

export const BASE_MODEL = "Qwen/Qwen2.5-1.5B-Instruct";
export const SHARED_MODEL = "shared-v1";
export const JOBS_PER_MONTH = 10;
export const USD_PER_GPU_HOUR = 0.35;

/** A customer's add-on continues from the shared one, so the LoRA rank is the same. */
export const PRESETS: Record<Preset, { settings: TrainingSettings; secondsPerExample: number; maxExtra: number }> = {
  quick: { settings: { epochs: 1, learning_rate: 0.0001, lora_rank: 16, batch_size: 2 }, secondsPerExample: 1.2, maxExtra: 40 },
  standard: { settings: { epochs: 3, learning_rate: 0.0001, lora_rank: 16, batch_size: 2 }, secondsPerExample: 1.2, maxExtra: 150 },
};
