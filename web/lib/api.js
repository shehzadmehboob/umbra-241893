export class ApiError extends Error {
  constructor(message, status, request) {
    super(message);
    this.status = status;
    this.request = request;
    /** Only a 4xx answer proves that nothing was committed. */
    this.definite = status >= 400 && status < 500;
  }
}
export async function api(path, body, token = sessionStorage.token) {
  let r;
  try {
    r = await fetch("/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError("No answer from the observatory", 0);
  }
  const request = r.headers.get("X-Request-Id");
  const data = await r.json().catch(() => null);
  if (r.ok && data) return data;
  const error = new ApiError(
    data?.message || "The observatory could not answer",
    r.status,
    request,
  );
  if (r.status === 401 && token)
    window.dispatchEvent(
      new CustomEvent("umbra:expired", { detail: error.message }),
    );
  throw error;
}
