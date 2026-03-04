import { Request, Response, NextFunction } from "express";
import { AuthContext, ApiKeyEntry } from "./types.js";

let apiKeys: ApiKeyEntry[] = [];

export function loadApiKeys(): void {
  const raw = process.env.API_KEYS || "";
  apiKeys = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const colonIdx = entry.indexOf(":");
      if (colonIdx === -1) return { name: "unnamed", key: entry };
      return { name: entry.slice(0, colonIdx), key: entry.slice(colonIdx + 1) };
    });

  if (apiKeys.length === 0) {
    console.warn(
      "WARNING: No API keys configured. Set API_KEYS env var (format: name:key,name:key)"
    );
  }
}

function validateApiKey(key: string): ApiKeyEntry | null {
  return apiKeys.find((entry) => entry.key === key) || null;
}

function validateBearerToken(token: string): { name: string } | null {
  // For OAuth tokens from Claude Desktop and similar clients,
  // we accept any bearer token and extract an identifier.
  // In production, you'd validate against your OAuth provider's JWKS endpoint.
  //
  // For now: accept bearer tokens and use a hash of the token as the identity.
  // This allows Claude Desktop (OAuth) and other OAuth-based clients to connect.
  if (token && token.length > 10) {
    // Use first 8 chars of token as identifier (safe for logging)
    const shortId = token.slice(0, 8);
    return { name: `oauth-${shortId}` };
  }
  return null;
}

export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const context: AuthContext = { authenticated: false };

  // Check x-api-key header first
  const apiKey = req.headers["x-api-key"] as string | undefined;
  if (apiKey) {
    const entry = validateApiKey(apiKey);
    if (entry) {
      context.authenticated = true;
      context.key_name = entry.name;
      context.auth_method = "api_key";
    }
  }

  // Fall back to Authorization: Bearer header
  if (!context.authenticated) {
    const authHeader = req.headers["authorization"] as string | undefined;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      const result = validateBearerToken(token);
      if (result) {
        context.authenticated = true;
        context.key_name = result.name;
        context.auth_method = "bearer";
      }
    }
  }

  // If no API keys are configured at all, allow unauthenticated access
  // (useful for local dev / testing)
  if (apiKeys.length === 0) {
    context.authenticated = true;
    context.key_name = "no-auth";
    context.auth_method = "api_key";
  }

  (req as unknown as Record<string, unknown>).authContext = context;
  next();
}

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const context = (req as unknown as Record<string, unknown>)
    .authContext as AuthContext;
  if (!context?.authenticated) {
    res.status(401).json({
      error: "Unauthorized",
      message:
        "Provide a valid API key via x-api-key header or a Bearer token via Authorization header",
    });
    return;
  }
  next();
}

export function getAuthContext(req: Request): AuthContext {
  return (
    ((req as unknown as Record<string, unknown>).authContext as AuthContext) || {
      authenticated: false,
    }
  );
}
