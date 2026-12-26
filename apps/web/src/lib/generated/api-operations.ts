// 자동 생성 파일입니다. 직접 수정하지 말고 `pnpm run contracts:generate`를 실행하세요.
// 원본: packages/contracts/openapi.yaml (x-status: planned 제외)

export const API_OPERATIONS = {
  "GET /admin/bookings": { method: "GET", path: "/admin/bookings" },
  "GET /admin/courses": { method: "GET", path: "/admin/courses" },
  "POST /admin/courses/{id}/review": { method: "POST", path: "/admin/courses/{id}/review" },
  "GET /admin/learning-requests": { method: "GET", path: "/admin/learning-requests" },
  "POST /admin/learning-requests/{id}/assist": { method: "POST", path: "/admin/learning-requests/{id}/assist" },
  "GET /admin/overview": { method: "GET", path: "/admin/overview" },
  "GET /admin/reviews": { method: "GET", path: "/admin/reviews" },
  "PATCH /admin/reviews/{id}/visibility": { method: "PATCH", path: "/admin/reviews/{id}/visibility" },
  "POST /admin/seasons/{seasonId}/anchor": { method: "POST", path: "/admin/seasons/{seasonId}/anchor" },
  "GET /admin/seasons/{seasonId}/snapshot": { method: "GET", path: "/admin/seasons/{seasonId}/snapshot" },
  "POST /admin/seasons/{seasonId}/snapshot": { method: "POST", path: "/admin/seasons/{seasonId}/snapshot" },
  "GET /admin/verifications": { method: "GET", path: "/admin/verifications" },
  "POST /admin/verifications/{id}/review": { method: "POST", path: "/admin/verifications/{id}/review" },
  "GET /admin/waitlist-entries": { method: "GET", path: "/admin/waitlist-entries" },
  "POST /auth/login": { method: "POST", path: "/auth/login" },
  "POST /auth/logout": { method: "POST", path: "/auth/logout" },
  "GET /auth/me": { method: "GET", path: "/auth/me" },
  "POST /auth/register": { method: "POST", path: "/auth/register" },
  "GET /bookings": { method: "GET", path: "/bookings" },
  "POST /bookings": { method: "POST", path: "/bookings" },
  "GET /bookings/{id}": { method: "GET", path: "/bookings/{id}" },
  "POST /bookings/{id}/cancel": { method: "POST", path: "/bookings/{id}/cancel" },
  "POST /bookings/{id}/complete": { method: "POST", path: "/bookings/{id}/complete" },
  "POST /bookings/{id}/pay": { method: "POST", path: "/bookings/{id}/pay" },
  "POST /bookings/{id}/reviews": { method: "POST", path: "/bookings/{id}/reviews" },
  "GET /conversations": { method: "GET", path: "/conversations" },
  "POST /conversations": { method: "POST", path: "/conversations" },
  "GET /conversations/{id}": { method: "GET", path: "/conversations/{id}" },
  "GET /conversations/{id}/messages": { method: "GET", path: "/conversations/{id}/messages" },
  "POST /conversations/{id}/messages": { method: "POST", path: "/conversations/{id}/messages" },
  "POST /conversations/{id}/proposals": { method: "POST", path: "/conversations/{id}/proposals" },
  "POST /conversations/{id}/proposals/{proposalId}/agree": { method: "POST", path: "/conversations/{id}/proposals/{proposalId}/agree" },
  "POST /conversations/{id}/read": { method: "POST", path: "/conversations/{id}/read" },
  "GET /courses": { method: "GET", path: "/courses" },
  "GET /courses/{id}": { method: "GET", path: "/courses/{id}" },
  "GET /courses/{id}/reviews": { method: "GET", path: "/courses/{id}/reviews" },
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
  "GET /seasons/current": { method: "GET", path: "/seasons/current" },
  "GET /student/reviews": { method: "GET", path: "/student/reviews" },
  "GET /subjects": { method: "GET", path: "/subjects" },
  "GET /tutor/ai-usage": { method: "GET", path: "/tutor/ai-usage" },
  "GET /tutor/availability": { method: "GET", path: "/tutor/availability" },
  "PUT /tutor/availability": { method: "PUT", path: "/tutor/availability" },
  "GET /tutor/courses": { method: "GET", path: "/tutor/courses" },
  "POST /tutor/courses": { method: "POST", path: "/tutor/courses" },
  "GET /tutor/courses/{courseId}/versions": { method: "GET", path: "/tutor/courses/{courseId}/versions" },
  "POST /tutor/courses/{courseId}/versions": { method: "POST", path: "/tutor/courses/{courseId}/versions" },
  "PATCH /tutor/courses/{id}": { method: "PATCH", path: "/tutor/courses/{id}" },
  "POST /tutor/courses/{id}/textbook-pdf": { method: "POST", path: "/tutor/courses/{id}/textbook-pdf" },
  "GET /tutor/courses/{id}/textbook-pdf/{exportId}": { method: "GET", path: "/tutor/courses/{id}/textbook-pdf/{exportId}" },
  "GET /tutor/courses/{id}/textbook-pdf/{exportId}/download": { method: "GET", path: "/tutor/courses/{id}/textbook-pdf/{exportId}/download" },
  "POST /tutor/courses/curriculum/draft": { method: "POST", path: "/tutor/courses/curriculum/draft" },
  "GET /tutor/demand-insights": { method: "GET", path: "/tutor/demand-insights" },
  "POST /tutor/profile": { method: "POST", path: "/tutor/profile" },
  "GET /tutor/reviews": { method: "GET", path: "/tutor/reviews" },
  "GET /tutor/settlements": { method: "GET", path: "/tutor/settlements" },
  "GET /tutor/subscription": { method: "GET", path: "/tutor/subscription" },
  "POST /tutor/subscription/cancel": { method: "POST", path: "/tutor/subscription/cancel" },
  "POST /tutor/subscription/subscribe": { method: "POST", path: "/tutor/subscription/subscribe" },
  "GET /tutor/tier": { method: "GET", path: "/tutor/tier" },
  "GET /tutors": { method: "GET", path: "/tutors" },
  "GET /tutors/{id}": { method: "GET", path: "/tutors/{id}" },
  "GET /tutors/{id}/availability": { method: "GET", path: "/tutors/{id}/availability" },
  "GET /tutors/{id}/reviews": { method: "GET", path: "/tutors/{id}/reviews" },
  "GET /tutors/{id}/season-badges": { method: "GET", path: "/tutors/{id}/season-badges" },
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
