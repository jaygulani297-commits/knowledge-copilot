import { app } from "./app";
import { config } from "./config";
import { migrate } from "./migrate";

await migrate();
app.listen(config.port, () => console.log(`API on http://localhost:${config.port}`));
