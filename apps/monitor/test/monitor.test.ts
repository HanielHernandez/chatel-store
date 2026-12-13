import assert from "node:assert/strict";
import { test } from "node:test";
import { backupCheck, DAILY, ERRORS, UPTIME } from "../src/checks.ts";
import { composeEmail } from "../src/index.ts";
import { type CheckResult, evaluate, type State } from "../src/policy.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function result(ok: boolean, rule = UPTIME, id = "api"): CheckResult {
  return { id, label: id, ok, detail: ok ? "OK" : "HTTP 503", rule };
}

/** Feeds a sequence of outcomes 5 minutes apart; returns notice kinds. */
function run(outcomes: boolean[], rule = UPTIME): string[] {
  let state: State = {};
  const kinds: string[] = [];
  outcomes.forEach((ok, index) => {
    const out = evaluate([result(ok, rule)], state, index * 5 * MINUTE);
    state = out.state;
    kinds.push(out.notices.map((n) => n.kind).join(",") || "-");
  });
  return kinds;
}

test("a single failed run does not alert", () => {
  assert.deepEqual(run([true, false, true, true]), ["-", "-", "-", "-"]);
});

test("two failures alert once, then recovery is announced", () => {
  assert.deepEqual(run([false, false, false, false, true, true]), [
    "-",
    "problem",
    "-",
    "-",
    "recovered",
    "-",
  ]);
});

test("a long outage reminds every 6 hours", () => {
  const kinds = run(Array(6 * 12 + 2).fill(false));
  assert.equal(kinds.filter((k) => k === "problem").length, 1);
  assert.equal(kinds.filter((k) => k === "reminder").length, 1);
  assert.equal(kinds[1 + 6 * 12], "reminder");
});

test("error spikes mail at most once per hour and send no recovery", () => {
  // Spike, quiet, spike 10 minutes later, then a spike after an hour.
  const outcomes = [false, true, false, ...Array(10).fill(true), false];
  const kinds = run(outcomes, ERRORS);
  assert.deepEqual(
    kinds.map((k, i) => (k === "-" ? null : `${i}:${k}`)).filter(Boolean),
    ["0:problem", "13:problem"],
  );
});

test("checks that did not run keep their state", () => {
  const first = evaluate([result(false, UPTIME, "home")], {}, 0);
  const second = evaluate([result(true)], first.state, 5 * MINUTE);
  assert.deepEqual(second.state.home, first.state.home);
});

test("the email leads with problems and is in Spanish", () => {
  const { subject, text } = composeEmail(
    [{ kind: "problem", check: result(false), since: 0 }],
    0,
  );
  assert.match(subject, /^\[Chatel\] Problema: api/);
  assert.match(text, /PROBLEMA: api/);
});

function bucket(objects: { key: string; size: number; uploaded: Date }[]) {
  return {
    list: async () => ({ objects, truncated: false }),
  };
}

test("backup check: recent backup is fine, old or missing alerts", async () => {
  const now = Date.UTC(2026, 11, 14, 12);
  const fresh = await backupCheck(
    bucket([
      {
        key: "db/daily/a.dump",
        size: 5000,
        uploaded: new Date(now - 50 * HOUR),
      },
      {
        key: "db/daily/b.dump",
        size: 5000,
        uploaded: new Date(now - 4 * HOUR),
      },
    ]),
    30 * HOUR,
    now,
  );
  assert.equal(fresh.ok, true);
  assert.equal(fresh.rule, DAILY);

  const old = await backupCheck(
    bucket([
      {
        key: "db/daily/a.dump",
        size: 5000,
        uploaded: new Date(now - 31 * HOUR),
      },
    ]),
    30 * HOUR,
    now,
  );
  assert.equal(old.ok, false);

  const empty = await backupCheck(bucket([]), 30 * HOUR, now);
  assert.equal(empty.ok, false);

  const tiny = await backupCheck(
    bucket([{ key: "db/daily/a.dump", size: 10, uploaded: new Date(now) }]),
    30 * HOUR,
    now,
  );
  assert.equal(tiny.ok, false);
});

test("tick: first run says hello, an outage alerts Slack and email once", async () => {
  const { tick } = await import("../src/index.ts");
  const store = new Map<string, string>();
  let apiUp = true;
  const sent: { to: string; body: string }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (
      url.startsWith("https://api.resend.com") ||
      url.startsWith("https://hooks.slack.com")
    ) {
      sent.push({ to: new URL(url).host, body: String(init?.body) });
      return new Response("{}", { status: 200 });
    }
    if (url.includes("/graphql")) {
      return Response.json({
        data: { viewer: { accounts: [{ workersInvocationsAdaptive: [] }] } },
        errors: null,
      });
    }
    if (url.startsWith("https://api.example")) {
      return new Response("", { status: apiUp ? 200 : 503 });
    }
    return new Response("", { status: 200 });
  }) as typeof fetch;
  const realTimeout = globalThis.setTimeout;
  // Skip the 3 s retry delay.
  globalThis.setTimeout = ((fn: () => void) =>
    realTimeout(fn, 0)) as typeof setTimeout;

  const env = {
    STATE: {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: string) => void store.set(key, value),
    },
    BACKUPS: bucket([]),
    API_URL: "https://api.example",
    WEB_URL: "https://web.example",
    WORKERS: "chatel-api",
    ERROR_THRESHOLD: "5",
    BACKUP_MAX_AGE_HOURS: "30",
    ALERT_FROM: "a@example.com",
    CF_ACCOUNT_ID: "x",
    CF_API_TOKEN: "t",
    ALERT_EMAIL: "me@example.com",
    RESEND_API_KEY: "k",
    SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T/B/X",
  };
  try {
    // 12:07 UTC: not the top of the hour, so no backup or home check.
    const at = (minutes: number) =>
      new Date(Date.UTC(2026, 11, 14, 12, 7 + minutes));
    await tick(env, at(0));
    assert.equal(sent.length, 2);
    assert.match(sent[0].body, /Monitor activo/);

    sent.length = 0;
    apiUp = false;
    await tick(env, at(5));
    assert.equal(sent.length, 0, "one failure is not enough");
    await tick(env, at(10));
    assert.deepEqual(sent.map((s) => s.to).sort(), [
      "api.resend.com",
      "hooks.slack.com",
    ]);
    assert.match(sent[0].body, /Problema: API/);

    sent.length = 0;
    await tick(env, at(15));
    assert.equal(sent.length, 0, "no repeat while it stays down");
    apiUp = true;
    await tick(env, at(20));
    assert.equal(sent.length, 2);
    assert.match(sent[0].body, /Resuelto/);
  } finally {
    globalThis.fetch = realFetch;
    globalThis.setTimeout = realTimeout;
  }
});
