const IORedis = require("ioredis");
require("dotenv").config();

// BullMQ requires maxRetriesPerRequest to be null.
const connection = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

connection.on("error", (err) => console.error("Redis error:", err.message));

module.exports = connection;
