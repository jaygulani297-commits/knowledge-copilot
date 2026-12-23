import express, { type ErrorRequestHandler } from "express";
import multer from "multer";
import { requireSession } from "./auth";
import { newId } from "./db";
import { HttpError, notFound } from "./http";
import { rateLimit } from "./limits";
import { admin } from "./routes/admin";
import { chat } from "./routes/chat";
import { datasets } from "./routes/datasets";
import { files } from "./routes/files";
import { session } from "./routes/session";
import { training } from "./routes/training";

export const app = express();
app.disable("x-powered-by");

app.use((request, response, next) => {
  const requestId = newId("req");
  const started = Date.now();
  response.locals.requestId = requestId;
  response.set({
    "X-Request-Id": requestId,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  response.on("finish", () => {
    // Path only: query strings and bodies can hold what a person typed.
    console.log(
      JSON.stringify({
        request_id: requestId,
        method: request.method,
        path: request.path,
        status: response.statusCode,
        ms: Date.now() - started,
        customer_id: response.locals.user?.customer_id,
      }),
    );
  });
  // A second guard behind the SameSite cookie against requests forged by another site.
  if (!["GET", "HEAD"].includes(request.method) && request.get("sec-fetch-site") === "cross-site") {
    throw new HttpError(403, "cross_site", "This request came from another site.");
  }
  next();
});

app.use(express.json({ limit: "100kb" }));
app.get("/api/health", (_request, response) => void response.json({ ok: true }));
app.use("/api", session);
app.use("/api", requireSession, rateLimit(600, 6000), datasets, files, chat, admin, training);
app.use(() => {
  throw notFound("address");
});

const onError: ErrorRequestHandler = (error, _request, response, _next) => {
  const request_id = response.locals.requestId as string;
  let known = error instanceof HttpError ? error : null;
  if (error instanceof multer.MulterError) {
    known = new HttpError(413, "upload_limit", "Upload at most 20 files, each under 25 MB.");
  } else if (error?.type === "entity.too.large" || error?.type === "entity.parse.failed") {
    known = new HttpError(400, "bad_request", "The request could not be read.");
  }
  if (!known) console.error(request_id, error);
  if (response.headersSent) {
    response.end();
    return;
  }
  response.status(known?.status ?? 500).json({
    error: {
      code: known?.code ?? "internal",
      message: known?.message ?? "Something went wrong on the server. Try again.",
      request_id,
    },
  });
};
app.use(onError);
