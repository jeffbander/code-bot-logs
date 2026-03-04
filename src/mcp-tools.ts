import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { insertLog, getRecentLogs, getProjectSummary } from "./db.js";

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "code-bot-logs",
    version: "1.0.0",
  });

  // Main tool: log an activity event
  server.tool(
    "log_activity",
    "Log a coding activity event. Use this when something significant happens — a git push, deployment, build completion, milestone reached, or major change made. Not for granular step-by-step updates.",
    {
      user: z
        .string()
        .describe("Who performed the action (person name, bot name, or email)"),
      platform: z
        .string()
        .describe(
          "Platform where this happened (e.g. claude-code, claude-desktop, replit, manus, cursor, github-actions, vercel)"
        ),
      project: z
        .string()
        .describe(
          "Project or repository name (e.g. 'my-app', 'org/repo-name')"
        ),
      event_type: z
        .enum([
          "git_push",
          "git_merge",
          "deploy",
          "build",
          "test",
          "release",
          "milestone",
          "config_change",
          "error",
          "other",
        ])
        .describe("Type of event"),
      summary: z
        .string()
        .describe(
          "Human-readable summary of what happened (1-2 sentences). E.g. 'Pushed authentication feature to main branch' or 'Deployed v2.1.0 to production'"
        ),
      details: z
        .object({
          branch: z.string().optional(),
          commit_hash: z.string().optional(),
          commit_message: z.string().optional(),
          url: z.string().optional(),
          version: z.string().optional(),
          environment: z.string().optional(),
          files_changed: z.number().optional(),
          extra: z.record(z.string(), z.unknown()).optional(),
        })
        .optional()
        .describe("Optional structured details about the event"),
    },
    async (params, extra) => {
      const authContext = (extra as Record<string, unknown>)._authContext as
        | { key_name?: string }
        | undefined;

      const id = await insertLog(
        {
          user: params.user,
          platform: params.platform,
          project: params.project,
          event_type: params.event_type,
          summary: params.summary,
          details: params.details as Record<string, unknown> | undefined,
        },
        authContext?.key_name
      );

      return {
        content: [
          {
            type: "text" as const,
            text: `Activity logged (id: ${id}). Event: ${params.event_type} on ${params.project} by ${params.user} via ${params.platform}.`,
          },
        ],
      };
    }
  );

  // Query recent activity
  server.tool(
    "get_recent_activity",
    "Get recent coding activity logs across all platforms and projects. Useful for checking what's been happening.",
    {
      limit: z
        .number()
        .min(1)
        .max(100)
        .default(20)
        .optional()
        .describe("Number of recent events to return (default 20, max 100)"),
      project: z
        .string()
        .optional()
        .describe("Filter by project name"),
      platform: z
        .string()
        .optional()
        .describe("Filter by platform"),
      user: z
        .string()
        .optional()
        .describe("Filter by user"),
      event_type: z
        .string()
        .optional()
        .describe("Filter by event type"),
    },
    async (params) => {
      const logs = await getRecentLogs({
        limit: params.limit || 20,
        project: params.project,
        platform: params.platform,
        user: params.user,
        event_type: params.event_type,
      });

      if (logs.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No activity logs found matching the given filters.",
            },
          ],
        };
      }

      const formatted = logs
        .map(
          (log) =>
            `[${log.timestamp}] ${log.event_type} | ${log.project} | ${log.user} (${log.platform})\n  ${log.summary}${
              log.details
                ? "\n  Details: " + JSON.stringify(log.details)
                : ""
            }`
        )
        .join("\n\n");

      return {
        content: [
          {
            type: "text" as const,
            text: `Recent activity (${logs.length} events):\n\n${formatted}`,
          },
        ],
      };
    }
  );

  // Project summary
  server.tool(
    "get_project_summary",
    "Get a summary of all projects with their activity counts, last activity time, and which platforms/users are involved.",
    async () => {
      const summary = await getProjectSummary();

      if (summary.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No projects found. No activity has been logged yet.",
            },
          ],
        };
      }

      const formatted = summary
        .map(
          (p) =>
            `${p.project}\n  Events: ${p.total_events} | Last: ${p.last_activity}\n  Platforms: ${p.platforms} | Users: ${p.users}`
        )
        .join("\n\n");

      return {
        content: [
          {
            type: "text" as const,
            text: `Project summary (${summary.length} projects):\n\n${formatted}`,
          },
        ],
      };
    }
  );

  return server;
}
