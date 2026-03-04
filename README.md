# Code Bot Logs

Centralized activity logging for coding agents. Deploys as a Cloud Run service that serves an MCP server — any coding assistant (Claude Code, Claude Desktop, Replit, Manus, Cursor, etc.) can connect and log what they're doing. A built-in dashboard shows all activity across platforms.

## What it does

- **MCP Server** at `/mcp` — coding agents discover and call tools to log activity
- **Dashboard** at `/` — real-time view of all activity across projects and platforms
- **REST API** at `/api/stats` — JSON endpoint for the dashboard data
- **Auth** — supports both API keys (`x-api-key` header) and OAuth bearer tokens (`Authorization: Bearer` header)

## MCP Tools

| Tool | Description |
|------|-------------|
| `log_activity` | Log a significant event (git push, deploy, build, etc.) |
| `get_recent_activity` | Query recent activity with optional filters |
| `get_project_summary` | Summary of all projects with stats |

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+
- MySQL 8.0+ (local or Cloud SQL)

### Setup

```bash
# Install dependencies
npm install

# Copy and edit environment config
cp .env.example .env
# Edit .env with your MySQL connection details and API keys

# Create the database
mysql -u root -e "CREATE DATABASE code_bot_logs;"

# Run migrations (creates tables)
npm run migrate

# Start the server
npm run dev
```

The dashboard will be at http://localhost:8080 and the MCP endpoint at http://localhost:8080/mcp.

## Deploy to Cloud Run

### 1. Set up Cloud SQL (MySQL)

```bash
# Create a Cloud SQL instance
gcloud sql instances create code-bot-logs \
  --database-version=MYSQL_8_0 \
  --tier=db-f1-micro \
  --region=us-central1

# Create the database
gcloud sql databases create code_bot_logs --instance=code-bot-logs

# Create a user
gcloud sql users create code_bot_logs \
  --instance=code-bot-logs \
  --password=YOUR_SECURE_PASSWORD
```

### 2. Build and deploy

```bash
# Build the container
gcloud builds submit --tag gcr.io/YOUR_PROJECT/code-bot-logs

# Deploy to Cloud Run
gcloud run deploy code-bot-logs \
  --image gcr.io/YOUR_PROJECT/code-bot-logs \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --add-cloudsql-instances YOUR_PROJECT:us-central1:code-bot-logs \
  --set-env-vars "DB_SOCKET_PATH=/cloudsql,DB_INSTANCE=YOUR_PROJECT:us-central1:code-bot-logs,DB_USER=code_bot_logs,DB_PASSWORD=YOUR_SECURE_PASSWORD,DB_NAME=code_bot_logs,API_KEYS=cli-team:sk-your-key-here,replit-bot:sk-another-key"
```

### 3. Verify

```bash
# Health check
curl https://YOUR_SERVICE_URL/health

# Test logging (via REST — useful for debugging)
curl -X POST https://YOUR_SERVICE_URL/mcp \
  -H "Content-Type: application/json" \
  -H "x-api-key: sk-your-key-here"
```

## Connecting Coding Agents

### Claude Code (CLI)

Add to your MCP config (`~/.claude/claude_desktop_config.json` or project-level):

```json
{
  "mcpServers": {
    "code-bot-logs": {
      "url": "https://YOUR_SERVICE_URL/mcp",
      "headers": {
        "x-api-key": "sk-your-key-here"
      }
    }
  }
}
```

### Claude Desktop

Add to Settings > MCP Servers:

- **URL**: `https://YOUR_SERVICE_URL/mcp`
- Claude Desktop will handle OAuth authentication automatically

### Other Agents (Replit, Manus, Cursor, etc.)

Any agent that supports MCP can connect using the streamable HTTP transport:

- **Endpoint**: `https://YOUR_SERVICE_URL/mcp`
- **Auth**: Include `x-api-key: YOUR_KEY` header, or `Authorization: Bearer YOUR_TOKEN`

For agents without native MCP support, you can call the REST-like MCP endpoint directly with JSON-RPC messages.

## Event Types

Use these standardized event types when logging:

| Type | When to use |
|------|-------------|
| `git_push` | Code pushed to a remote repository |
| `git_merge` | Branch merged (PR merged, etc.) |
| `deploy` | Application deployed to an environment |
| `build` | Build completed (success or failure) |
| `test` | Test suite run completed |
| `release` | New version released |
| `milestone` | Significant progress point reached |
| `config_change` | Configuration or infrastructure changed |
| `error` | Something went wrong |
| `other` | Anything else noteworthy |

## Architecture

```
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│  Claude Code  │  │ Claude Desktop│  │   Replit      │
│  (CLI)        │  │ (OAuth)       │  │   (API key)   │
└──────┬───────┘  └──────┬───────┘  └──────┬───────┘
       │                  │                  │
       └──────────┬───────┴──────────┬───────┘
                  │   HTTPS / MCP    │
                  ▼                  ▼
         ┌────────────────────────────┐
         │     Cloud Run Service      │
         │  ┌──────────────────────┐  │
         │  │  Express Server      │  │
         │  │  ├── /mcp (MCP)      │  │
         │  │  ├── / (Dashboard)   │  │
         │  │  └── /api (REST)     │  │
         │  └──────────────────────┘  │
         └─────────────┬──────────────┘
                       │
                       ▼
              ┌────────────────┐
              │   Cloud SQL    │
              │   (MySQL)      │
              └────────────────┘
```

## API Keys

API keys are configured via the `API_KEYS` environment variable:

```
API_KEYS=name1:key1,name2:key2
```

Each key has a name (used for tracking) and a secret. Example:

```
API_KEYS=jeff-cli:sk-abc123,replit-bot:sk-def456,manus:sk-ghi789
```

The key name appears in the dashboard so you can see which integration sent each log.
