import { type ApiEndpoint } from "../generated/api-operations";

// NestJS routes are registered without a global /api prefix.
export function getApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    // 브라우저에서 다른 기기(192.168.x.x 사설망 등)로 접속한 경우 현재 접속 호스트의 4000 포트를 우선 사용한다.
    if (window.location.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return `${window.location.protocol}//${window.location.hostname}:4000`;
    }
  }
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (envUrl) {
    // 혹시 /api 가 뒤에 붙어있다면 제거한다 (NestJS 라우트는 global /api 접두사 없이 등록됨)
    return envUrl.replace(/\/api\/?$/, "").replace(/\/+$/, "");
  }
  return "http://localhost:4000";
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function parseErrorBody(response: Response): Promise<{ code: string; message: string }> {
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

export async function request<T>(
  endpoint: ApiEndpoint,
  options: Omit<RequestInit, "method"> = {},
  query?: string,
): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint.path}${query ? `?${query}` : ""}`;
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    ...options,
    method: endpoint.method,
    headers,
  });

  if (!response.ok) {
    const { code, message } = await parseErrorBody(response);
    throw new ApiError(response.status, code, message);
  }

  // 204 No Content
  if (response.status === 204) {
    return {} as T;
  }

  return (await response.json()) as T;
}
