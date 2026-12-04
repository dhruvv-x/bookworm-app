export const notFound = (req, res) => {
  res
    .status(404)
    .json({ message: `Route ${req.method} ${req.originalUrl} not found` });
};

// Express recognises an error handler by its 4 arguments - keep `next`.
export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  // express.json() failures
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Malformed JSON body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body is too large" });
  }

  // Mongoose: bad ObjectId in a query, etc.
  if (err.name === "CastError") {
    return res.status(400).json({ message: `Invalid ${err.path}` });
  }

  // Mongoose: schema validation failed
  if (err.name === "ValidationError" && err.errors) {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return res.status(400).json({ message: errors[0].message, errors });
  }

  // Mongo unique index violation (race conditions the pre-checks can miss)
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    return res.status(409).json({
      message: field ? `${field} already exists` : "Duplicate value",
    });
  }

  // Anything else: log the details server-side, never leak them to the client.
  console.error(`${req.method} ${req.originalUrl} ->`, err);
  res.status(500).json({ message: "Internal server error" });
};
