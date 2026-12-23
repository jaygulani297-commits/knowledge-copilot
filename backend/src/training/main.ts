import { migrate } from "../migrate";
import { runOneTrainingJob } from "./worker";

await migrate();
console.log("Trainer waiting for jobs");
for (;;) {
  const busy = await runOneTrainingJob().catch((error) => {
    console.error(error);
    return false;
  });
  if (!busy) await new Promise((resolve) => setTimeout(resolve, 2000));
}
