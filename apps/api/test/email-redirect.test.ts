import assert from "node:assert/strict";
import { test } from "node:test";
import { redirectEmail } from "../src/services/email/client.js";

const message = {
  from: "Chatel <staging@chatelmarket.com>",
  to: ["duena@example.com", "otra@example.com"],
  cc: "copia@example.com",
  bcc: ["oculta@example.com"],
  replyTo: "cliente@example.com",
  subject: "Nuevo pedido",
  text: "Hola",
};

test("without a redirect address, the message is unchanged", () => {
  assert.deepEqual(redirectEmail(message, undefined), message);
});

test("with a redirect address, only that address receives it", () => {
  const redirected = redirectEmail(message, "seguro@example.com");
  assert.equal(redirected.to, "seguro@example.com");
  assert.equal(redirected.cc, undefined);
  assert.equal(redirected.bcc, undefined);
  assert.equal(redirected.text, "Hola");
  assert.equal(redirected.replyTo, "cliente@example.com");
  assert.match(
    redirected.subject,
    /duena@example\.com, otra@example\.com, copia@example\.com, oculta@example\.com\] Nuevo pedido$/,
  );
});
