const { Queue } = require("bullmq");
const connection = require("../config/redis");

// Retries with exponential backoff: a failed email, webhook or payout is retried, not lost.
const defaultJobOptions = {
  attempts: 6,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: 500,
  removeOnFail: 1000,
};

const emailQueue = new Queue("email", { connection, defaultJobOptions });
const webhookQueue = new Queue("webhooks", { connection, defaultJobOptions });
const payoutQueue = new Queue("payouts", { connection, defaultJobOptions });
const maintenanceQueue = new Queue("maintenance", { connection, defaultJobOptions });

module.exports = { emailQueue, webhookQueue, payoutQueue, maintenanceQueue };
