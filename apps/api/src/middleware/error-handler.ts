import type { ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import { ApiError } from "../http/errors.js";
import { errorBody } from "../http/respond.js";

export const errorHandler: ErrorHandler = (error, c) => {
  if (error instanceof ApiError) {
    return c.json(
      errorBody(error.code, error.message, error.details),
      error.status,
      error.headers,
    );
  }

  if (error instanceof HTTPException) {
    return c.json(errorBody("HTTP_ERROR", error.message), error.status);
  }

  console.error(error);
  return c.json(errorBody("INTERNAL_ERROR", "Internal server error"), 500);
};

export const notFound: NotFoundHandler = (c) => {
  return c.json(errorBody("NOT_FOUND", "Not found"), 404);
};
