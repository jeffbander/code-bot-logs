export interface ActivityLog {
  id: number;
  timestamp: string;
  user: string;
  platform: string;
  project: string;
  event_type: string;
  summary: string;
  details: Record<string, unknown> | null;
  api_key_name: string | null;
  created_at: string;
}

export interface LogInput {
  user: string;
  platform: string;
  project: string;
  event_type: string;
  summary: string;
  details?: Record<string, unknown>;
}

export interface AuthContext {
  authenticated: boolean;
  key_name?: string;
  auth_method?: "api_key" | "bearer";
}

export interface ApiKeyEntry {
  name: string;
  key: string;
}
