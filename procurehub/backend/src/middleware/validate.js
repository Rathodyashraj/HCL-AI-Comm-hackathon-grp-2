/**
 * Validates req.body, req.query and req.params with Zod schemas.
 * Parsed values are put on req.valid (Express 5 makes req.query read-only),
 * and req.body is replaced with its parsed value.
 * A ZodError goes to errorHandler, which returns 400 VALIDATION_ERROR.
 *
 * Usage: router.post('/x', validate({ body: schema }), controller.create)
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const valid = {};
    for (const part of ['body', 'query', 'params']) {
      if (schemas[part]) valid[part] = schemas[part].parse(req[part] ?? {});
    }
    req.valid = valid;
    if (valid.body !== undefined) req.body = valid.body;
    next();
  };
}
