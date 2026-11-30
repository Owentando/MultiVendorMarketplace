const HttpError = require("../utils/httpError");

const PRIVACY_NOTICE_VERSION = "1.0";

function assertPrivacyNoticeAcknowledged(value) {
  if (value !== true) {
    throw new HttpError(400, "Please acknowledge the Privacy Notice before creating an account.");
  }
}

module.exports = { PRIVACY_NOTICE_VERSION, assertPrivacyNoticeAcknowledged };
