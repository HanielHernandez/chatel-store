/**
 * chatel-monitor: every 5 minutes, checks that Chatel is up, that its
 * Workers are not failing, and that the database backup is recent, and
 * notifies when something changes: by email (ALERT_EMAIL, through Resend)
 * and/or in a Slack channel (SLACK_WEBHOOK_URL), whichever is configured.
 *
 * It is a separate Worker so a broken API or web deploy cannot take the
 * alerts down with it. It has no public URL. See docs/backups-and-alerts.md.
 */
import {
  type BackupBucket,
  backupCheck,
  errorChecks,
  httpCheck,
  SLOW_UPTIME,
  UPTIME,
} from "./checks.ts";
import {
  type CheckResult,
  evaluate,
  type Notice,
  type State,
} from "./policy.ts";

export type Env = {
  STATE: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string): Promise<void>;
  };
  BACKUPS: BackupBucket;
  API_URL: string;
  WEB_URL: string;
  /** Comma-separated Worker names whose errors are counted. */
  WORKERS: string;
  /** Failed invocations in 5 minutes that trigger an email. */
  ERROR_THRESHOLD: string;
  /** Hours after which the newest backup counts as old. */
  BACKUP_MAX_AGE_HOURS: string;
  ALERT_FROM: string;
  CF_ACCOUNT_ID: string;
  // Secrets. Email needs both ALERT_EMAIL and RESEND_API_KEY; Slack needs
  // SLACK_WEBHOOK_URL. At least one channel must be set.
  ALERT_EMAIL?: string;
  RESEND_API_KEY?: string;
  SLACK_WEBHOOK_URL?: string;
  CF_API_TOKEN: string;
};

type Stored = { checks: State; startedAt?: number };

const STATE_KEY = "state";
const MINUTE = 60_000;

/** Runs every check due at `now`. */
export async function runChecks(env: Env, now: Date): Promise<CheckResult[]> {
  const minute = now.getUTCMinutes();
  // Pages that reach the database run every 30 minutes, so the monitor
  // does not keep the Neon compute awake on its own.
  const halfHourly = minute % 30 < 5;
  const hourly = minute < 5;

  // Analytics lag a minute or two: count the 5 minutes ending 2 min ago.
  const until = new Date(
    Math.floor(now.getTime() / MINUTE) * MINUTE - 2 * MINUTE,
  );
  const since = new Date(until.getTime() - 5 * MINUTE);

  const jobs: Promise<CheckResult | CheckResult[]>[] = [
    httpCheck(
      "api",
      "API (api.chatelmarket.com)",
      `${env.API_URL}/health`,
      UPTIME,
    ),
    httpCheck(
      "web",
      "Sitio web (chatelmarket.com)",
      `${env.WEB_URL}/terms`,
      UPTIME,
    ),
    errorChecks({
      accountId: env.CF_ACCOUNT_ID,
      apiToken: env.CF_API_TOKEN,
      scripts: env.WORKERS.split(",")
        .map((name) => name.trim())
        .filter(Boolean),
      threshold: Number(env.ERROR_THRESHOLD) || 5,
      since,
      until,
    }),
  ];
  if (halfHourly) {
    jobs.push(
      httpCheck(
        "home",
        "Página de inicio (tienda con datos de la base)",
        `${env.WEB_URL}/`,
        SLOW_UPTIME,
      ),
    );
  }
  if (hourly) {
    const maxAge = (Number(env.BACKUP_MAX_AGE_HOURS) || 30) * 60 * MINUTE;
    jobs.push(backupCheck(env.BACKUPS, maxAge, now.getTime()));
  }
  return (await Promise.all(jobs)).flat();
}

const TIME_ZONE = "America/Managua";

function localTime(ms: number): string {
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: TIME_ZONE,
  }).format(new Date(ms));
}

/** One email for every notice of this run. */
export function composeEmail(
  notices: readonly Notice[],
  now: number,
): { subject: string; text: string } {
  const problems = notices.filter((notice) => notice.kind !== "recovered");
  const subject = problems.length
    ? `[Chatel] Problema: ${problems.map((n) => n.check.label).join("; ")}`
    : `[Chatel] Resuelto: ${notices.map((n) => n.check.label).join("; ")}`;

  const lines = notices.map((notice) => {
    const heading =
      notice.kind === "problem"
        ? "PROBLEMA"
        : notice.kind === "reminder"
          ? "SIGUE FALLANDO"
          : "RESUELTO";
    const since = notice.since ? ` (desde ${localTime(notice.since)})` : "";
    return `${heading}: ${notice.check.label}${since}\n${notice.check.detail}`;
  });
  const text = [
    ...lines,
    "",
    `Revisado: ${localTime(now)} (hora de Nicaragua).`,
    "Registros: Cloudflare → Workers y Pages → el Worker → Observability.",
    "Cómo actuar: docs/backups-and-alerts.md en el repositorio.",
  ].join("\n\n");
  return { subject, text };
}

type Message = { subject: string; text: string };

async function sendEmail(env: Env, message: Message): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.ALERT_FROM,
      to: (env.ALERT_EMAIL ?? "").split(",").map((address) => address.trim()),
      ...message,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // The response body can echo request details; log only the status.
    throw new Error(`Resend answered HTTP ${response.status}`);
  }
}

async function sendSlack(url: string, message: Message): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: `*${message.subject}*\n\n${message.text}` }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Slack answered HTTP ${response.status}`);
  }
}

/**
 * Sends `message` to every configured channel. Throws only if no channel
 * got it, so one broken channel does not block the other.
 */
async function notify(env: Env, message: Message): Promise<void> {
  const sends: Promise<void>[] = [];
  if (env.ALERT_EMAIL && env.RESEND_API_KEY)
    sends.push(sendEmail(env, message));
  if (env.SLACK_WEBHOOK_URL)
    sends.push(sendSlack(env.SLACK_WEBHOOK_URL, message));
  if (!sends.length) {
    throw new Error(
      "No alert channel: set ALERT_EMAIL + RESEND_API_KEY or SLACK_WEBHOOK_URL.",
    );
  }
  const outcomes = await Promise.allSettled(sends);
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") console.error(String(outcome.reason));
  }
  if (outcomes.every((outcome) => outcome.status === "rejected")) {
    throw new Error("Every alert channel failed.");
  }
}

export async function tick(env: Env, now: Date): Promise<void> {
  const raw = await env.STATE.get(STATE_KEY);
  const stored: Stored = raw ? (JSON.parse(raw) as Stored) : { checks: {} };

  const results = await runChecks(env, now);
  const { state, notices } = evaluate(results, stored.checks, now.getTime());

  for (const result of results) {
    if (!result.ok) console.warn(`${result.id}: ${result.detail}`);
  }

  let startedAt = stored.startedAt;
  if (startedAt === undefined) {
    // First run: confirm that alerts reach every channel.
    await notify(env, {
      subject: "[Chatel] Monitor activo",
      text: [
        "El monitor de Chatel está funcionando. Te avisará por este medio si la API o la web dejan de responder, si hay errores en los Workers o si el respaldo diario no se hizo.",
        "",
        "Estado actual:",
        ...results.map(
          (r) => `- ${r.ok ? "OK" : "FALLA"}: ${r.label}. ${r.detail}`,
        ),
      ].join("\n"),
    });
    startedAt = now.getTime();
  }

  if (notices.length) {
    // If every channel fails, the state is not saved, so the next run retries.
    await notify(env, composeEmail(notices, now.getTime()));
  }

  const next: Stored = { checks: state, startedAt };
  const serialized = JSON.stringify(next);
  if (serialized !== raw) {
    await env.STATE.put(STATE_KEY, serialized);
  }
}

export default {
  async scheduled(
    controller: { scheduledTime: number },
    env: Env,
  ): Promise<void> {
    await tick(env, new Date(controller.scheduledTime));
  },
};
