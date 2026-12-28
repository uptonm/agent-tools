export const requests: Request[] = [];
export const key = "sk_test_connectorSentinel";
export const testUser = {
  id: "user_test",
  first_name: "Jane",
  last_name: "Tester",
  created_at: 1000,
  last_sign_in_at: null,
  email_addresses: [{ email_address: "jane+clerk_test@example.com" }],
  external_accounts: [
    { provider: "google", email_address: "linked@example.com" },
  ],
  saml_accounts: [],
  enterprise_accounts: [],
  password_enabled: true,
  two_factor_enabled: false,
  phone_numbers: ["+12025550123"],
  private_metadata: { role: "privateSentinel" },
};
const cursor = {
  retention_floor: 1,
  searched_from: 2,
  searched_to: 3000,
  next_page_status: "unknown",
};
const group = {
  group_id: "sia_test",
  group_type: "sign_in",
  started_at: 10,
  status: "failed",
  event_count: 1,
};
const event = {
  ...group,
  type: "sign_in.failed",
  id: "019d8e31-a1bc-7e07-9347-0fd20b25c475",
  event_time: 1234567890123,
};
const hidden = {
  subject: "privateSentinel",
  url: "https://example.com/privateSentinel",
  phone: "+12025550123",
};
const realFetch = globalThis.fetch;
async function fakeFetch(input: string | URL | Request, init?: RequestInit) {
  const request = new Request(input, init);
  const { origin, pathname } = new URL(request.url);
  if (origin !== "https://api.clerk.com") return realFetch(input, init);
  requests.push(request);
  const auth = request.headers.get("authorization");
  if (auth === "Bearer sk_test_wrongHalf")
    return Response.json({ environment_type: "production" });
  if (auth !== `Bearer ${key}`)
    return Response.json(
      { errors: [{ code: "clerk_key_invalid", message: "privateSentinel" }] },
      { status: 401 },
    );
  const answers: Record<string, unknown> = {
    "GET /v1/instance": { environment_type: "development" },
    "GET /v1/domains": {
      data: [{ name: "test.example.com", is_satellite: false }],
    },
    "GET /v1/users/count": { total_count: 1 },
    "GET /v1/users": [testUser],
    "GET /v1/users/user_test": testUser,
    "DELETE /v1/users/user_test": { id: "user_test", deleted: true },
    "GET /v1/logs": { cursor, data: [{ ...group, ...hidden }] },
    "GET /v1/logs/groups/sia_test/events": {
      cursor,
      data: [{ ...event, ...hidden }],
    },
    [`GET /v1/logs/${event.event_time}%3A${event.id}`]: {
      ...event,
      payload: { ...hidden, error_code: "form_identifier_not_found" },
    },
  };
  const body = answers[`${request.method} ${pathname}`];
  return body
    ? Response.json(body)
    : Response.json(
        { errors: [{ code: "resource_not_found" }] },
        { status: 404 },
      );
}
globalThis.fetch = Object.assign(fakeFetch, realFetch);
