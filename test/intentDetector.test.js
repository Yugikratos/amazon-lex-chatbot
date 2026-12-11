import { test } from "node:test";
import assert from "node:assert/strict";
import { detectIntent, extractSlots, INTENTS } from "../src/intentDetector.js";

test("detects a greeting with high confidence", () => {
  const intent = detectIntent("Hello there");
  assert.equal(intent.name, INTENTS.GREETING);
  assert.equal(intent.confidence, 0.95);
  assert.equal(intent.state, "Fulfilled");
});

test("an explicit request for a human wins over other keywords", () => {
  const intent = detectIntent("I have a problem with my order, let me talk to a human");
  assert.equal(intent.name, INTENTS.TALK_TO_AGENT);
});

test("unknown text falls back with low confidence", () => {
  const intent = detectIntent("what is the weather on mars");
  assert.equal(intent.name, INTENTS.FALLBACK);
  assert.equal(intent.confidence, 0.2);
  assert.equal(intent.state, "Failed");
});

test("keywords match whole words, not fragments inside other words", () => {
  // "hi" appears inside "this" and "which"; that must not count as a greeting.
  assert.equal(detectIntent("which one is this").name, INTENTS.FALLBACK);
  // Simple inflections still match.
  assert.equal(detectIntent("tracking my orders").name, INTENTS.CHECK_ORDER_STATUS);
  assert.equal(detectIntent("the parcel was returned").name, INTENTS.RAISE_COMPLAINT);
});

test("extracts an order id slot for order-status requests", () => {
  const slots = extractSlots("track my order ord12345", INTENTS.CHECK_ORDER_STATUS);
  assert.equal(slots.orderId.value.interpretedValue, "ORD12345");

  const missing = extractSlots("where is my order", INTENTS.CHECK_ORDER_STATUS);
  assert.equal(missing.orderId, null);
});

test("infers the complaint type and order id for complaints", () => {
  const damaged = extractSlots("my item arrived damaged, order ORD55821", INTENTS.RAISE_COMPLAINT);
  assert.equal(damaged.complaintType.value.interpretedValue, "DamagedItem");
  assert.equal(damaged.orderId.value.interpretedValue, "ORD55821");

  const refund = extractSlots("I want a refund", INTENTS.RAISE_COMPLAINT);
  assert.equal(refund.complaintType.value.interpretedValue, "Refund");
});
