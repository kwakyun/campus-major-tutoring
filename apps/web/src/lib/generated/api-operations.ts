// 자동 생성 파일입니다. 직접 수정하지 말고 `pnpm run contracts:generate`를 실행하세요.
// 원본: packages/contracts/openapi.yaml (x-status: planned 제외)

export const API_OPERATIONS = {
  "GET /admin/learning-requests": { method: "GET", path: "/admin/learning-requests" },
  "POST /admin/learning-requests/{id}/assist": { method: "POST", path: "/admin/learning-requests/{id}/assist" },
  "GET /admin/waitlist-entries": { method: "GET", path: "/admin/waitlist-entries" },
  "GET /bookings": { method: "GET", path: "/bookings" },
  "POST /bookings": { method: "POST", path: "/bookings" },
  "GET /bookings/{id}": { method: "GET", path: "/bookings/{id}" },
  "POST /bookings/{id}/pay": { method: "POST", path: "/bookings/{id}/pay" },
  "GET /conversations": { method: "GET", path: "/conversations" },
  "POST /conversations": { method: "POST", path: "/conversations" },
  "GET /conversations/{id}": { method: "GET", path: "/conversations/{id}" },
  "GET /conversations/{id}/messages": { method: "GET", path: "/conversations/{id}/messages" },
  "POST /conversations/{id}/messages": { method: "POST", path: "/conversations/{id}/messages" },
  "POST /conversations/{id}/proposals": { method: "POST", path: "/conversations/{id}/proposals" },
  "POST /conversations/{id}/proposals/{proposalId}/agree": { method: "POST", path: "/conversations/{id}/proposals/{proposalId}/agree" },
  "GET /courses": { method: "GET", path: "/courses" },
  "GET /courses/{id}": { method: "GET", path: "/courses/{id}" },
  "GET /health": { method: "GET", path: "/health" },
  "GET /health/whoami": { method: "GET", path: "/health/whoami" },
  "GET /learning-requests": { method: "GET", path: "/learning-requests" },
  "POST /learning-requests": { method: "POST", path: "/learning-requests" },
  "GET /learning-requests/{id}": { method: "GET", path: "/learning-requests/{id}" },
  "POST /learning-requests/{id}/waitlist": { method: "POST", path: "/learning-requests/{id}/waitlist" },
  "POST /learning-requests/{id}/waitlist/{waitlistId}/withdraw": { method: "POST", path: "/learning-requests/{id}/waitlist/{waitlistId}/withdraw" },
  "POST /learning-requests/{id}/withdraw": { method: "POST", path: "/learning-requests/{id}/withdraw" },
  "GET /life-zones": { method: "GET", path: "/life-zones" },
  "GET /recommendations": { method: "GET", path: "/recommendations" },
  "POST /recommendations/events": { method: "POST", path: "/recommendations/events" },
  "POST /recommendations/query": { method: "POST", path: "/recommendations/query" },
  "GET /subjects": { method: "GET", path: "/subjects" },
  "GET /tutor/availability": { method: "GET", path: "/tutor/availability" },
  "PUT /tutor/availability": { method: "PUT", path: "/tutor/availability" },
  "GET /tutor/courses": { method: "GET", path: "/tutor/courses" },
  "POST /tutor/courses": { method: "POST", path: "/tutor/courses" },
  "GET /tutor/courses/{courseId}/versions": { method: "GET", path: "/tutor/courses/{courseId}/versions" },
  "POST /tutor/courses/{courseId}/versions": { method: "POST", path: "/tutor/courses/{courseId}/versions" },
  "PATCH /tutor/courses/{id}": { method: "PATCH", path: "/tutor/courses/{id}" },
  "POST /tutor/courses/curriculum/draft": { method: "POST", path: "/tutor/courses/curriculum/draft" },
  "POST /tutor/profile": { method: "POST", path: "/tutor/profile" },
  "GET /tutors": { method: "GET", path: "/tutors" },
  "GET /tutors/{id}": { method: "GET", path: "/tutors/{id}" },
  "GET /tutors/{id}/availability": { method: "GET", path: "/tutors/{id}/availability" },
  "GET /verifications": { method: "GET", path: "/verifications" },
  "POST /verifications": { method: "POST", path: "/verifications" },
  "GET /verifications/{id}": { method: "GET", path: "/verifications/{id}" },
} as const;

export type ApiOperation = keyof typeof API_OPERATIONS;
export type HttpMethod = (typeof API_OPERATIONS)[ApiOperation]["method"];

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
}

/** operation 키와 경로 변수로 실제 요청 경로를 만든다. */
export function apiEndpoint(operation: ApiOperation, params: Record<string, string> = {}): ApiEndpoint {
  const { method, path } = API_OPERATIONS[operation];
  const resolved = path.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`경로 변수 ${name}가 필요합니다: ${operation}`);
    return encodeURIComponent(value);
  });
  return { method, path: resolved };
}
