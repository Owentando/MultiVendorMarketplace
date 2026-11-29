// Central error handler: turns thrown errors into consistent JSON responses.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // Unique-violation and bad-input errors from PostgreSQL
  if (err.code === "23505") return res.status(409).json({ success: false, message: "That record already exists." });
  if (err.code === "23514" || err.code === "22P02") {
    return res.status(400).json({ success: false, message: "Some of the submitted values are not valid." });
  }

  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    success: false,
    message: status >= 500 && process.env.NODE_ENV === "production" ? "Something went wrong on our side." : err.message,
  });
}

function notFound(req, res) {
  res.status(404).json({ success: false, message: `No route for ${req.method} ${req.originalUrl}` });
}

module.exports = { errorHandler, notFound };
