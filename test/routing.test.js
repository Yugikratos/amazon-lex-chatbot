import { test } from "node:test";
import assert from "node:assert/strict";
import { recognizeText } from "../src/mockLex.js";
import { CONVERSATION_STATES, getSession } from "../src/sessionStore.js";
import {
  acceptTask,
  addLiveMessage,
  createAgentTask,
  endTask,
  listAgentTasks,
  listWaitingTasks
} from "../src/liveChatStore.js";

let counter = 0;
const newSessionId = () => `test-session-${process.pid}-${counter++}`;

test("order status with an order id is resolved by the bot and closes the conversation", () => {
  const response = recognizeText({ sessionId: newSessionId(), message: "track my order ORD12345" });
  assert.equal(response.connectAction, "EndConversation");
  assert.equal(response.conversationState, CONVERSATION_STATES.ENDED);
  assert.equal(response.sessionState.dialogAction.type, "Close");
  assert.match(response.messages[0].content, /ORD12345/);
});

test("order status without an id keeps the bot active and asks for the id", () => {
  const response = recognizeText({ sessionId: newSessionId(), message: "where is my order" });
  assert.equal(response.connectAction, "ContinueBot");
  assert.equal(response.conversationState, CONVERSATION_STATES.BOT_ACTIVE);
  assert.equal(response.sessionState.dialogAction.type, "ElicitIntent");
});

test("asking for an agent routes to the live-agent queue", () => {
  const response = recognizeText({ sessionId: newSessionId(), message: "connect me to a representative" });
  assert.equal(response.connectAction, "TransferToAgent");
  assert.equal(response.conversationState, CONVERSATION_STATES.WAITING_FOR_AGENT);
});

test("session state accumulates turns and keeps earlier slots", () => {
  const sessionId = newSessionId();
  recognizeText({ sessionId, message: "my parcel is broken, order ORD77777" });
  const second = recognizeText({ sessionId, message: "hello?" });

  assert.equal(second.sessionState.sessionAttributes.turnCount, "2");
  assert.equal(second.slots.orderId.value.interpretedValue, "ORD77777");
  assert.equal(getSession(sessionId).history.length, 2);
});

test("live-agent task lifecycle: queue, accept, chat, end", () => {
  const sessionId = newSessionId();
  const task = createAgentTask({ sessionId, customerMessage: "I need a human" });
  assert.equal(task.state, CONVERSATION_STATES.WAITING_FOR_AGENT);
  assert.ok(listWaitingTasks().some((waiting) => waiting.taskId === task.taskId));

  // A second handoff request for the same session reuses the open task.
  assert.equal(createAgentTask({ sessionId, customerMessage: "hello?" }), task);

  acceptTask({ taskId: task.taskId, agentId: "agent-1" });
  assert.equal(task.state, CONVERSATION_STATES.AGENT_CONNECTED);
  assert.ok(!listWaitingTasks().some((waiting) => waiting.taskId === task.taskId));
  assert.ok(listAgentTasks("agent-1").some((mine) => mine.taskId === task.taskId));
  assert.throws(() => acceptTask({ taskId: task.taskId, agentId: "agent-2" }), /not waiting/);

  addLiveMessage({ taskId: task.taskId, sender: "agent", content: "Hi, how can I help?" });
  assert.equal(task.messages.at(-1).sender, "agent");

  endTask(task.taskId);
  assert.equal(task.state, CONVERSATION_STATES.ENDED);
  assert.equal(listAgentTasks("agent-1").some((mine) => mine.taskId === task.taskId), false);
});

test("operations on unknown tasks fail loudly", () => {
  assert.throws(() => acceptTask({ taskId: "task-missing", agentId: "agent-1" }), /not found/);
  assert.throws(() => endTask("task-missing"), /not found/);
});
