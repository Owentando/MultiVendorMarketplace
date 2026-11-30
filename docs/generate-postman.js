// Generates docs/Mandi.postman_collection.json:  node docs/generate-postman.js
const fs = require("fs");
const path = require("path");

const json = { "Content-Type": "application/json" };
const auth = (v) => ({ Authorization: `Bearer {{${v}}}` });

// [folder, name, method, path, role-variable|null, body|null, test script|null]
const saveToken = (v) => [
  `const r = pm.response.json();`,
  `pm.test("login ok", () => pm.response.to.have.status(200));`,
  `pm.collectionVariables.set("${v}", r.token);`,
];

const endpoints = [
  ["Auth", "Login as buyer", "POST", "/auth/login", null, { email: "buyer@mandi.test", password: "Buyer123!" }, saveToken("buyerToken")],
  ["Auth", "Login as vendor", "POST", "/auth/login", null, { email: "vendor1@mandi.test", password: "Vendor123!" }, saveToken("vendorToken")],
  ["Auth", "Login as admin", "POST", "/auth/login", null, { email: "admin@mandi.test", password: "Admin123!" }, saveToken("adminToken")],
  ["Auth", "Register buyer", "POST", "/auth/register", null, { name: "New Buyer", email: "new.buyer@example.com", password: "Passw0rd!", role: "buyer", privacyNoticeAcknowledged: true }],
  ["Auth", "Register vendor", "POST", "/auth/register", null, { name: "New Vendor", email: "new.vendor@example.com", password: "Passw0rd!", role: "vendor", businessName: "Demo Traders", taxId: "TAX-9999", bankAccount: "PLACEHOLDER", privacyNoticeAcknowledged: true }],
  ["Auth", "Current user", "GET", "/auth/me", "buyerToken"],
  ["Auth", "Forgot password", "POST", "/auth/forgot-password", null, { email: "buyer@mandi.test" }],
  ["Auth", "Reset password", "POST", "/auth/reset-password", null, { email: "buyer@mandi.test", token: "<token from email>", password: "NewPassw0rd!" }],
  ["Users", "Update profile", "PUT", "/users/profile", "buyerToken", { name: "Sara Buyer", avatarUrl: "https://picsum.photos/seed/sara/200" }],
  ["Catalog", "List categories", "GET", "/categories"],
  ["Catalog", "Search + filters", "GET", "/products?q=mug&category=home-kitchen&minPrice=10&maxPrice=80&minRating=4&inStock=true&sort=price_asc&page=1&limit=12"],
  ["Catalog", "Product details", "GET", "/products/1"],
  ["Catalog", "Post a review (after delivery)", "POST", "/products/1/reviews", "buyerToken", { rating: 5, comment: "Great quality." }],
  ["Vendor", "Get business profile", "GET", "/vendors/me", "vendorToken"],
  ["Vendor", "Update business profile", "PUT", "/vendors/me", "vendorToken", { businessName: "Karigar Crafts", taxId: "TAX-1002", bankAccount: "PLACEHOLDER", stripeAccountId: "" }],
  ["Vendor", "List my products", "GET", "/vendors/products", "vendorToken"],
  ["Vendor", "Create product", "POST", "/vendors/products", "vendorToken", { name: "Test product", description: "Created from Postman", price: "19.99", stock: 10, categoryId: 1, images: "https://picsum.photos/seed/test/640/480" }],
  ["Vendor", "Update product", "PUT", "/vendors/products/1", "vendorToken", { name: "Hand-thrown ceramic mug", description: "Updated", price: "24.00", stock: 40, categoryId: 1, images: "" }],
  ["Vendor", "Archive product", "PATCH", "/vendors/products/1/archive", "vendorToken", { archived: true }],
  ["Vendor", "Delete product", "DELETE", "/vendors/products/99", "vendorToken"],
  ["Vendor", "My orders", "GET", "/vendors/orders", "vendorToken"],
  ["Vendor", "Mark order shipped", "PATCH", "/vendors/orders/1/ship", "vendorToken", { trackingNumber: "TRK123456" }],
  ["Vendor", "My payouts", "GET", "/vendors/payouts", "vendorToken"],
  ["Vendor", "My stats", "GET", "/vendors/stats", "vendorToken"],
  ["Checkout", "Preview cart (server pricing)", "POST", "/checkout/preview", "buyerToken", { items: [{ productId: 1, quantity: 2 }, { productId: 6, quantity: 1 }] }],
  ["Checkout", "Create checkout + PaymentIntent", "POST", "/checkout", "buyerToken", { items: [{ productId: 1, quantity: 2 }, { productId: 6, quantity: 1 }], shippingAddress: "12 Demo Street, Pretoria, 0001" }, [
    `const r = pm.response.json();`,
    `pm.test("created", () => pm.response.to.have.status(201));`,
    `pm.collectionVariables.set("checkoutRef", r.checkoutRef);`,
  ]],
  ["Checkout", "Confirm payment (after card is confirmed)", "POST", "/checkout/confirm", "buyerToken", { checkoutRef: "{{checkoutRef}}" }],
  ["Payments", "Stripe publishable key", "GET", "/payments/config"],
  ["Orders", "My orders", "GET", "/orders", "buyerToken"],
  ["Orders", "Order details + audit trail", "GET", "/orders/1", "buyerToken"],
  ["Orders", "Confirm delivery", "POST", "/orders/1/confirm-delivery", "buyerToken"],
  ["Orders", "Cancel unpaid order", "POST", "/orders/1/cancel", "buyerToken"],
  ["Orders", "Request refund", "POST", "/orders/1/refund-request", "buyerToken", { reason: "Item arrived damaged." }],
  ["Admin", "Stats and analytics", "GET", "/admin/stats", "adminToken"],
  ["Admin", "List users", "GET", "/admin/users", "adminToken"],
  ["Admin", "Activate / deactivate user", "PATCH", "/admin/users/2/active", "adminToken", { active: true }],
  ["Admin", "List vendors", "GET", "/admin/vendors", "adminToken"],
  ["Admin", "Approve / reject vendor", "PATCH", "/admin/vendors/3", "adminToken", { status: "APPROVED" }],
  ["Admin", "List products", "GET", "/admin/products", "adminToken"],
  ["Admin", "Flag product", "PATCH", "/admin/products/1/flag", "adminToken", { flagged: true, reason: "Needs review" }],
  ["Admin", "Remove product", "DELETE", "/admin/products/99", "adminToken"],
  ["Admin", "List orders", "GET", "/admin/orders", "adminToken"],
  ["Admin", "List disputes", "GET", "/admin/disputes", "adminToken"],
  ["Admin", "Resolve dispute", "POST", "/admin/disputes/1/resolve", "adminToken", { decision: "approve", note: "Refund approved." }],
  ["Admin", "List payouts", "GET", "/admin/payouts", "adminToken"],
  ["Admin", "Approve payout", "POST", "/admin/payouts/1/approve", "adminToken"],
  ["Admin", "Reject payout", "POST", "/admin/payouts/1/reject", "adminToken", { note: "Under review" }],
  ["Admin", "Transaction ledger", "GET", "/admin/ledger", "adminToken"],
  ["Admin", "Rebuild search index", "POST", "/admin/reindex", "adminToken"],
  ["System", "Health check", "GET", "/health"],
];

const folders = {};
for (const [folder, name, method, p, tokenVar, body, script] of endpoints) {
  const header = [];
  if (body) header.push({ key: "Content-Type", value: "application/json" });
  if (tokenVar) header.push({ key: "Authorization", value: `Bearer {{${tokenVar}}}` });
  const item = {
    name,
    request: {
      method,
      header,
      url: { raw: `{{baseUrl}}${p}`, host: ["{{baseUrl}}"], path: p.replace(/^\//, "").split("?")[0].split("/") },
      ...(body ? { body: { mode: "raw", raw: JSON.stringify(body, null, 2) } } : {}),
    },
  };
  if (p.includes("?")) item.request.url.query = p.split("?")[1].split("&").map((kv) => ({ key: kv.split("=")[0], value: kv.split("=")[1] }));
  if (script) item.event = [{ listen: "test", script: { type: "text/javascript", exec: script } }];
  (folders[folder] ||= []).push(item);
}

const collection = {
  info: {
    name: "Mandi Marketplace API",
    description: "Run the three Login requests first; they store tokens in collection variables. Webhook endpoint (POST /payments/webhook) needs Stripe's signature header, so test it with the Stripe CLI instead.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  variable: [
    { key: "baseUrl", value: "http://localhost:5000/api" },
    { key: "buyerToken", value: "" }, { key: "vendorToken", value: "" }, { key: "adminToken", value: "" }, { key: "checkoutRef", value: "" },
  ],
  item: Object.entries(folders).map(([name, item]) => ({ name, item })),
};

fs.writeFileSync(path.join(__dirname, "Mandi.postman_collection.json"), JSON.stringify(collection, null, 2));
console.log(`Wrote ${endpoints.length} requests in ${Object.keys(folders).length} folders.`);
