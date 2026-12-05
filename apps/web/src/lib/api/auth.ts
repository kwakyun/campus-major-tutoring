import { ApiError, getApiBaseUrl, parseErrorBody } from "./http";
import { apiEndpoint, type ApiEndpoint } from "../generated/api-operations";

export type UserRole = "learner" | "tutor" | "operator";

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  roles: UserRole[];
  identityVerificationStatus: "self_reported" | "pending" | "verified" | "rejected";
  schoolAffiliation: {
    campusId: string | null;
    affiliationType: "enrolled" | "prep" | "none";
  };
  freelancerAcknowledgedAt?: string | null;
  operatorPermissions?: string[];
}

export interface RegisterPayload {
  email: string;
  password: string;
  displayName: string;
  role: "learner" | "tutor";
  affiliationType?: "enrolled" | "prep" | "none";
  campusId?: string | null;
  freelancerNoticeAccepted?: boolean;
  freelancerAgreementAccepted?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

interface AuthResponseBody {
  user: AuthUser;
}

async function parseError(response: Response): Promise<{ code: string; message: string }> {
  try {
    const body = (await response.json()) as { code?: string; message?: string; error?: string };
    return {
      code: body.code ?? "API_ERROR",
      message: body.message ?? body.error ?? `요청 실패 (상태 코드: ${response.status})`,
    };
  } catch {
    return {
      code: "NETWORK_OR_PARSE_ERROR",
      message: `요청 실패 (상태 코드: ${response.status})`,
    };
  }
}

async function authRequest<T>(endpoint: ApiEndpoint, body?: unknown): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint.path}`;
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    method: endpoint.method,
    credentials: "include",
    cache: "no-store",
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    const err = await parseError(response);
    throw new ApiError(response.status, err.code, err.message);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}

export async function register(payload: RegisterPayload): Promise<AuthUser> {
  const data = await authRequest<AuthResponseBody>(apiEndpoint("POST /auth/register"), payload);
  return data.user;
}

export async function login(payload: LoginPayload): Promise<AuthUser> {
  const data = await authRequest<AuthResponseBody>(apiEndpoint("POST /auth/login"), payload);
  return data.user;
}

export async function logout(): Promise<void> {
  await authRequest<Record<string, never>>(apiEndpoint("POST /auth/logout"));
}

export async function fetchMe(): Promise<AuthUser | null> {
  try {
    const response = await fetch(`${getApiBaseUrl()}${apiEndpoint("GET /auth/me").path}`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (response.status === 401) {
      return null;
    }

    // AuthModule이 app.module.ts에 아직 연결되지 않은 경우 /health/whoami로 폴백
    if (response.status === 404) {
      const whoamiRes = await fetch(`${getApiBaseUrl()}${apiEndpoint("GET /health/whoami").path}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (!whoamiRes.ok) return null;
      const whoami = (await whoamiRes.json()) as {
        userId: string;
        roles: UserRole[];
        identityVerificationStatus: AuthUser["identityVerificationStatus"];
        schoolAffiliation: AuthUser["schoolAffiliation"];
      };
      return {
        ...whoami,
        email: `${whoami.userId}@local.dev`,
        displayName: whoami.userId,
        freelancerAcknowledgedAt: null,
      };
    }

    if (!response.ok) {
      const err = await parseError(response);
      throw new ApiError(response.status, err.code, err.message);
    }

    return (await response.json()) as AuthUser;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    return null;
  }
}

export function getDashboardPathForRoles(roles: UserRole[] | undefined): string {
  if (!roles || roles.length === 0) return "/courses";
  if (roles.includes("operator")) return "/admin";
  if (roles.includes("tutor")) return "/tutor/courses";
  return "/courses";
}
