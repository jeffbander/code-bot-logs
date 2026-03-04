import express from "express";
import { randomUUID } from "crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp-tools.js";
import { runMigrations, getDashboardStats, getPool } from "./db.js";
import {
  loadApiKeys,
  authenticate,
  requireAuth,
  getAuthContext,
} from "./auth.js";
import path from "path";

const app = express();
const PORT = parseInt(process.env.PORT || "8080");

// Parse JSON bodies
app.use(express.json());

// Load API keys from env
loadApiKeys();

// Auth middleware on all routes
app.use(authenticate);

// --- MCP Endpoint (Streamable HTTP) ---
// Store active transports by session ID
const transports = new Map<string, StreamableHTTPServerTransport>();

app.post("/mcp", requireAuth, async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  // If we have a session ID and transport, reuse it
  if (sessionId && transports.has(sessionId)) {
    const transport = transports.get(sessionId)!;
    await transport.handleRequest(req, res, req.body);
    return;
  }

  // New session - check for initialization
  if (!sessionId) {
    // Create new server + transport for this session
    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });

    // Attach auth context so tools can access it
    const authContext = getAuthContext(req);
    (transport as unknown as Record<string, unknown>)._authContext = authContext;

    transport.onclose = () => {
      const sid = (transport as unknown as Record<string, string>).sessionId;
      if (sid) transports.delete(sid);
    };

    await server.connect(transport);

    // Store transport by its session ID after connection
    await transport.handleRequest(req, res, req.body);

    // Extract session ID from response headers and store
    const newSessionId = res.getHeader("mcp-session-id") as string;
    if (newSessionId) {
      transports.set(newSessionId, transport);
    }
    return;
  }

  // Session ID provided but not found - client needs to reinitialize
  res.status(404).json({ error: "Session not found. Please reinitialize." });
});

// Handle GET for SSE stream (if client supports it)
app.get("/mcp", requireAuth, async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (sessionId && transports.has(sessionId)) {
    const transport = transports.get(sessionId)!;
    await transport.handleRequest(req, res);
    return;
  }
  res.status(404).json({ error: "Session not found" });
});

// Handle DELETE for session cleanup
app.delete("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (sessionId && transports.has(sessionId)) {
    const transport = transports.get(sessionId)!;
    await transport.handleRequest(req, res);
    transports.delete(sessionId);
    return;
  }
  res.status(404).json({ error: "Session not found" });
});

// --- REST API for dashboard ---
app.get("/api/stats", async (_req, res) => {
  try {
    const stats = await getDashboardStats();
    res.json(stats);
  } catch (err) {
    console.error("Error fetching stats:", err);
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

// --- Dashboard ---
app.get("/", (_req, res) => {
  res.sendFile(path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "dashboard.html"));
});
app.use("/public", express.static(path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public")));

// --- Health check ---
app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// --- Startup ---
async function start() {
  try {
    await runMigrations();
    console.log("Database migrations complete.");
  } catch (err) {
    console.error("Migration error (continuing anyway):", err);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`code-bot-logs server running on port ${PORT}`);
    console.log(`Dashboard: http://localhost:${PORT}/`);
    console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
    console.log(`Health check: http://localhost:${PORT}/health`);
  });
}

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("Shutting down...");
  const pool = getPool();
  await pool.end();
  process.exit(0);
});

start();
