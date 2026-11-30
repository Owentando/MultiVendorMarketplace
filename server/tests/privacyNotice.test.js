const test = require("node:test");
const assert = require("node:assert/strict");
const { PRIVACY_NOTICE_VERSION, assertPrivacyNoticeAcknowledged } = require("../services/privacyNotice");

test("registration requires an explicit privacy notice acknowledgement", () => {
  assert.doesNotThrow(() => assertPrivacyNoticeAcknowledged(true));
  assert.throws(() => assertPrivacyNoticeAcknowledged(false), { status: 400 });
  assert.throws(() => assertPrivacyNoticeAcknowledged(undefined), { status: 400 });
  assert.equal(PRIVACY_NOTICE_VERSION, "1.0");
});
