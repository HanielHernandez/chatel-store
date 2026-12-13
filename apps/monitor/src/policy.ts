/**
 * When a failing check becomes an email. Pure, so it can be tested
 * without Cloudflare.
 *
 * - A check alerts after `failuresToAlert` failures in a row, so a single
 *   blip does not send mail.
 * - While it keeps failing, it reminds again every `repeatAfterMs`.
 * - With `notifyRecovery`, the first success after an alert sends a
 *   "resolved" email. Without it (error spikes), the alert time is kept
 *   as a cooldown, so a flapping check mails at most once per period.
 */

export type Rule = {
  failuresToAlert: number;
  repeatAfterMs: number;
  notifyRecovery: boolean;
};

export type CheckResult = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  rule: Rule;
};

export type CheckState = {
  failures: number;
  since?: number;
  alertedAt?: number;
};

export type State = Record<string, CheckState>;

export type Notice = {
  kind: "problem" | "reminder" | "recovered";
  check: CheckResult;
  since?: number;
};

export function evaluate(
  results: readonly CheckResult[],
  previous: State,
  now: number,
): { state: State; notices: Notice[] } {
  const state: State = { ...previous };
  const notices: Notice[] = [];

  for (const check of results) {
    const before = previous[check.id] ?? { failures: 0 };
    const { rule } = check;

    if (check.ok) {
      if (before.alertedAt !== undefined && rule.notifyRecovery) {
        notices.push({ kind: "recovered", check, since: before.since });
      }
      const cooling =
        !rule.notifyRecovery &&
        before.alertedAt !== undefined &&
        now - before.alertedAt < rule.repeatAfterMs;
      if (cooling) {
        state[check.id] = { failures: 0, alertedAt: before.alertedAt };
      } else {
        delete state[check.id];
      }
      continue;
    }

    const next: CheckState = {
      failures: before.failures + 1,
      since: before.since ?? now,
      alertedAt: before.alertedAt,
    };
    if (next.failures >= rule.failuresToAlert) {
      if (before.alertedAt === undefined) {
        notices.push({ kind: "problem", check, since: next.since });
        next.alertedAt = now;
      } else if (now - before.alertedAt >= rule.repeatAfterMs) {
        notices.push({
          kind: before.failures === 0 ? "problem" : "reminder",
          check,
          since: next.since,
        });
        next.alertedAt = now;
      }
    }
    state[check.id] = next;
  }

  return { state, notices };
}
