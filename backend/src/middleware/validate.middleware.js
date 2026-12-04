const SOURCES = ["body", "query", "params"];

/**
 * validate({ body?, query?, params? })
 *
 * Runs each provided Zod schema against the matching part of the request.
 * On success the parsed (trimmed / coerced / defaulted / stripped) data is
 * stored on req.validated.{body,query,params}.
 *
 * Why not overwrite req.query? In Express 5, req.query is a read-only getter,
 * so `req.query = parsed` throws. req.validated works everywhere.
 */
export const validate = (schemas) => (req, res, next) => {
  const validated = {};
  const errors = [];

  for (const source of SOURCES) {
    const schema = schemas[source];
    if (!schema) continue;

    // req.body is undefined in Express 5 when no body was sent
    const result = schema.safeParse(req[source] ?? {});

    if (result.success) {
      validated[source] = result.data;
    } else {
      for (const issue of result.error.issues) {
        errors.push({
          in: source,
          field: issue.path.join(".") || source,
          message: issue.message,
        });
      }
    }
  }

  if (errors.length > 0) {
    // `message` keeps the mobile app's existing `data.message` contract working.
    return res.status(400).json({ message: errors[0].message, errors });
  }

  req.validated = validated;
  next();
};
