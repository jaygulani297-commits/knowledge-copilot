import { migrate } from "../migrate";
import { runOneJob } from "./ingest";

await migrate();
console.log("Worker waiting for jobs");
for (;;) {
  const busy = await runOneJob().catch((error) => {
    console.error(error);
    return false;
  });
  if (!busy) await new Promise((resolve) => setTimeout(resolve, 1000));
}
