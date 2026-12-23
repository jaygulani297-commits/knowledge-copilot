import { Router } from "express";
import { adminOf, HttpError } from "../http";

/** Training is the next stage. These answer honestly until the queue and GPU worker exist. */
export const training = Router();

training.get("/training-jobs", (_request, response) => {
  adminOf(response);
  response.json([]);
});

training.all(
  ["/training-jobs", "/training-jobs/:id", "/training-estimate", "/models/:id/comparison"],
  (_request, response) => {
    adminOf(response);
    throw new HttpError(501, "not_built", "Training is not connected yet.");
  },
);
