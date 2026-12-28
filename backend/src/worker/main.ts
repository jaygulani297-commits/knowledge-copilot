import { migrate } from "../migrate";
import { embedPassages } from "./embed";
import { runOneJob } from "./ingest";

await migrate();
console.log("Worker waiting for jobs");
// Left alone for a while after a failure, such as a model server that is not running.
let embedAfter = 0;
for (;;) {
  let embedded = false;
  if (Date.now() >= embedAfter) {
    embedded = await embedPassages().catch((error) => {
      console.error("search by meaning is not ready:", (error as Error).message);
      embedAfter = Date.now() + 30_000;
      return false;
    });
  }
  const busy = await runOneJob().catch((error) => {
    console.error(error);
    return false;
  });
  if (!busy && !embedded) await new Promise((resolve) => setTimeout(resolve, 1000));
}
