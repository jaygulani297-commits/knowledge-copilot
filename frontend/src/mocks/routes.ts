import { adminRoutes } from "./handlers/admin";
import { chatRoutes } from "./handlers/chat";
import { datasetRoutes } from "./handlers/datasets";
import { fileRoutes } from "./handlers/files";
import { modelRoutes } from "./handlers/models";
import { sessionRoutes } from "./handlers/session";
import { trainingRoutes } from "./handlers/training";

export const routes = [
  ...sessionRoutes,
  ...chatRoutes,
  ...datasetRoutes,
  ...trainingRoutes,
  ...modelRoutes,
  ...fileRoutes,
  ...adminRoutes,
];
