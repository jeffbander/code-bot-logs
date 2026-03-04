import mysql from "mysql2/promise";
import { ActivityLog, LogInput } from "./types.js";
import fs from "fs";
import path from "path";

let pool: mysql.Pool;

export function getPool(): mysql.Pool {
  if (!pool) {
    const socketPath = process.env.DB_SOCKET_PATH;

    pool = mysql.createPool({
      ...(socketPath
        ? { socketPath: `${socketPath}/${process.env.DB_INSTANCE || ""}` }
        : {
            host: process.env.DB_HOST || "127.0.0.1",
            port: parseInt(process.env.DB_PORT || "3306"),
          }),
      user: process.env.DB_USER || "code_bot_logs",
      password: process.env.DB_PASSWORD || "",
      database: process.env.DB_NAME || "code_bot_logs",
      waitForConnections: true,
      connectionLimit: 10,
      idleTimeout: 60000,
    });
  }
  return pool;
}

export async function runMigrations(): Promise<void> {
  const db = getPool();
  const migrationsDir = path.join(
    path.dirname(new URL(import.meta.url).pathname),
    "..",
    "migrations"
  );

  const files = fs.readdirSync(migrationsDir).sort();
  for (const file of files) {
    if (!file.endsWith(".sql")) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    const statements = sql
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await db.execute(stmt);
    }
    console.log(`Migration applied: ${file}`);
  }
}

export async function insertLog(
  input: LogInput,
  apiKeyName?: string
): Promise<number> {
  const db = getPool();
  const [result] = await db.execute(
    `INSERT INTO activity_logs (user, platform, project, event_type, summary, details, api_key_name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.user,
      input.platform,
      input.project,
      input.event_type,
      input.summary,
      input.details ? JSON.stringify(input.details) : null,
      apiKeyName || null,
    ]
  );
  return (result as mysql.ResultSetHeader).insertId;
}

export async function getRecentLogs(options: {
  limit?: number;
  project?: string;
  platform?: string;
  user?: string;
  event_type?: string;
}): Promise<ActivityLog[]> {
  const db = getPool();
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (options.project) {
    conditions.push("project = ?");
    params.push(options.project);
  }
  if (options.platform) {
    conditions.push("platform = ?");
    params.push(options.platform);
  }
  if (options.user) {
    conditions.push("user = ?");
    params.push(options.user);
  }
  if (options.event_type) {
    conditions.push("event_type = ?");
    params.push(options.event_type);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = Math.min(options.limit || 50, 200);
  params.push(limit);

  const [rows] = await db.execute(
    `SELECT * FROM activity_logs ${where} ORDER BY timestamp DESC LIMIT ?`,
    params
  );

  return (rows as ActivityLog[]).map((row) => ({
    ...row,
    details:
      typeof row.details === "string" ? JSON.parse(row.details) : row.details,
  }));
}

export async function getProjectSummary(): Promise<
  Array<{
    project: string;
    total_events: number;
    last_activity: string;
    platforms: string;
    users: string;
  }>
> {
  const db = getPool();
  const [rows] = await db.execute(`
    SELECT
      project,
      COUNT(*) as total_events,
      MAX(timestamp) as last_activity,
      GROUP_CONCAT(DISTINCT platform) as platforms,
      GROUP_CONCAT(DISTINCT user) as users
    FROM activity_logs
    GROUP BY project
    ORDER BY last_activity DESC
  `);
  return rows as Array<{
    project: string;
    total_events: number;
    last_activity: string;
    platforms: string;
    users: string;
  }>;
}

export async function getDashboardStats(): Promise<{
  total_events: number;
  events_today: number;
  active_projects: number;
  active_platforms: number;
  recent: ActivityLog[];
  by_project: Array<{
    project: string;
    total_events: number;
    last_activity: string;
    platforms: string;
    users: string;
  }>;
}> {
  const db = getPool();

  const [totalRows] = await db.execute(
    `SELECT COUNT(*) as total FROM activity_logs`
  );
  const [todayRows] = await db.execute(
    `SELECT COUNT(*) as total FROM activity_logs WHERE DATE(timestamp) = CURDATE()`
  );
  const [projectRows] = await db.execute(
    `SELECT COUNT(DISTINCT project) as total FROM activity_logs`
  );
  const [platformRows] = await db.execute(
    `SELECT COUNT(DISTINCT platform) as total FROM activity_logs`
  );

  const recent = await getRecentLogs({ limit: 50 });
  const by_project = await getProjectSummary();

  const asArr = (r: unknown) => r as Array<Record<string, number>>;

  return {
    total_events: asArr(totalRows)[0]?.total ?? 0,
    events_today: asArr(todayRows)[0]?.total ?? 0,
    active_projects: asArr(projectRows)[0]?.total ?? 0,
    active_platforms: asArr(platformRows)[0]?.total ?? 0,
    recent,
    by_project,
  };
}
