import type { CheckResult, Rule } from "./policy.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Site down: two failed runs in a row (10 minutes), reminder every 6 h. */
export const UPTIME: Rule = {
  failuresToAlert: 2,
  repeatAfterMs: 6 * HOUR,
  notifyRecovery: true,
};

/** A check that runs every 30 minutes: one failed run is enough. */
export const SLOW_UPTIME: Rule = { ...UPTIME, failuresToAlert: 1 };

/** Error spike: at most one email per Worker per hour. */
export const ERRORS: Rule = {
  failuresToAlert: 1,
  repeatAfterMs: HOUR,
  notifyRecovery: false,
};

/** Old backup, or the monitor itself misconfigured: once a day. */
export const DAILY: Rule = {
  failuresToAlert: 1,
  repeatAfterMs: 24 * HOUR,
  notifyRecovery: true,
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchOnce(url: string, timeoutMs: number): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: { "user-agent": "chatel-monitor" },
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    return response.status === 200 ? "" : `respondió HTTP ${response.status}`;
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      return `no respondió en ${timeoutMs / 1000} s`;
    }
    return `no se pudo conectar (${error instanceof Error ? error.message : "error"})`;
  }
}

/** GET `url` expecting 200, with one retry after 3 s for blips. */
export async function httpCheck(
  id: string,
  label: string,
  url: string,
  rule: Rule,
): Promise<CheckResult> {
  let problem = await fetchOnce(url, 10_000);
  if (problem) {
    await sleep(3_000);
    problem = await fetchOnce(url, 10_000);
  }
  return {
    id,
    label,
    ok: !problem,
    detail: problem ? `${url} ${problem}` : `${url} OK`,
    rule,
  };
}

type InvocationGroup = {
  sum: { requests: number };
  dimensions: {
    scriptName: string;
    status: string;
    httpResponseStatus: number;
  };
};

const QUERY = `query($account: String!, $since: Time!, $until: Time!, $scripts: [string!]) {
  viewer { accounts(filter: { accountTag: $account }) {
    workersInvocationsAdaptive(limit: 1000, filter: {
      datetime_geq: $since, datetime_lt: $until, scriptName_in: $scripts
    }) {
      sum { requests }
      dimensions { scriptName status httpResponseStatus }
    }
  } }
}`;

/** Outcomes that are not the Worker's fault, or not failures at all. */
const NORMAL_OUTCOMES = new Set(["success", "clientDisconnected"]);

/**
 * Counts failed invocations per Worker between `since` and `until` from
 * Cloudflare's analytics: HTTP 5xx responses plus invocations that threw,
 * ran out of CPU or memory (crons and queues included).
 */
export async function errorChecks(options: {
  accountId: string;
  apiToken: string;
  scripts: string[];
  threshold: number;
  since: Date;
  until: Date;
}): Promise<CheckResult[]> {
  const { scripts, threshold } = options;
  let groups: InvocationGroup[];
  try {
    const response = await fetch(
      "https://api.cloudflare.com/client/v4/graphql",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${options.apiToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          query: QUERY,
          variables: {
            account: options.accountId,
            since: options.since.toISOString(),
            until: options.until.toISOString(),
            scripts,
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const body = (await response.json()) as {
      data?: {
        viewer?: {
          accounts?: { workersInvocationsAdaptive?: InvocationGroup[] }[];
        };
      };
      errors?: { message: string }[] | null;
    };
    const rows = body.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive;
    if (!response.ok || body.errors?.length || !rows) {
      throw new Error(
        body.errors?.map((e) => e.message).join("; ") ||
          `HTTP ${response.status}`,
      );
    }
    groups = rows;
  } catch (error) {
    return [
      {
        id: "analytics",
        label: "Monitor: lectura de errores de Cloudflare",
        ok: false,
        detail: `No se pudo consultar la analítica de Workers (${error instanceof Error ? error.message : "error"}). Revisa el secreto CF_API_TOKEN del Worker chatel-monitor.`,
        rule: DAILY,
      },
    ];
  }

  const results: CheckResult[] = [
    {
      id: "analytics",
      label: "Monitor: lectura de errores de Cloudflare",
      ok: true,
      detail: "OK",
      rule: DAILY,
    },
  ];
  for (const script of scripts) {
    const counts = new Map<string, number>();
    let total = 0;
    for (const { sum, dimensions } of groups) {
      if (dimensions.scriptName !== script) continue;
      const failed =
        !NORMAL_OUTCOMES.has(dimensions.status) ||
        dimensions.httpResponseStatus >= 500;
      if (!failed) continue;
      const key =
        dimensions.httpResponseStatus >= 500
          ? `HTTP ${dimensions.httpResponseStatus}`
          : dimensions.status;
      counts.set(key, (counts.get(key) ?? 0) + sum.requests);
      total += sum.requests;
    }
    const breakdown = [...counts]
      .map(([key, count]) => `${count} × ${key}`)
      .join(", ");
    const minutes = Math.round(
      (options.until.getTime() - options.since.getTime()) / MINUTE,
    );
    results.push({
      id: `errors:${script}`,
      label: `Errores en el Worker ${script}`,
      ok: total < threshold,
      detail: total
        ? `${total} invocaciones fallidas en ${minutes} min (${breakdown}).`
        : "Sin errores.",
      rule: ERRORS,
    });
  }
  return results;
}

/** The subset of the R2 binding this check uses. */
export type BackupBucket = {
  list(options: { prefix: string; cursor?: string }): Promise<{
    objects: { key: string; size: number; uploaded: Date }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

/** Fails when the newest daily database backup is older than `maxAgeMs`. */
export async function backupCheck(
  bucket: BackupBucket,
  maxAgeMs: number,
  now: number,
): Promise<CheckResult> {
  let newest: { key: string; size: number; uploaded: Date } | undefined;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: "db/daily/", cursor });
    for (const object of page.objects) {
      if (!newest || object.uploaded > newest.uploaded) newest = object;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  const label = "Respaldo diario de la base de datos";
  if (!newest) {
    return {
      id: "backup",
      label,
      ok: false,
      detail:
        "No hay ningún respaldo en chatel-backups/db/daily/. Revisa el workflow «Respaldo de la base de datos» en GitHub Actions.",
      rule: DAILY,
    };
  }
  const ageHours = (now - newest.uploaded.getTime()) / HOUR;
  const tooSmall = newest.size < 1024;
  return {
    id: "backup",
    label,
    ok: ageHours * HOUR <= maxAgeMs && !tooSmall,
    detail: tooSmall
      ? `El último respaldo (${newest.key}) pesa solo ${newest.size} bytes.`
      : `El último respaldo es ${newest.key}, de hace ${Math.round(ageHours)} h.${
          ageHours * HOUR > maxAgeMs
            ? " Revisa el workflow «Respaldo de la base de datos» en GitHub Actions."
            : ""
        }`,
    rule: DAILY,
  };
}
