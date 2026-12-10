export interface PublicUser {
  id?: number;
  student_id: string;
  name: string;
  gender: string;
  role: string;
  status: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type FetchFn = typeof fetch;

async function parseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorMessage(data: unknown, fallback: string): string {
  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof (data as { message: unknown }).message === "string"
  ) {
    return (data as { message: string }).message;
  }
  return fallback;
}

function userFrom(data: unknown): PublicUser {
  return (data as { user: PublicUser }).user;
}

export interface RegisterInput {
  student_id: string;
  name: string;
  gender: string;
  password: string;
}

export async function registerUser(
  input: RegisterInput,
  fetchFn: FetchFn = fetch,
): Promise<PublicUser> {
  const response = await fetchFn("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Registration failed. Please try again."),
    );
  }
  return userFrom(data);
}

export async function loginUser(
  input: { student_id: string; password: string },
  fetchFn: FetchFn = fetch,
): Promise<PublicUser> {
  const response = await fetchFn("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Sign-in failed. Please try again."),
    );
  }
  return userFrom(data);
}

export async function logoutUser(fetchFn: FetchFn = fetch): Promise<void> {
  const response = await fetchFn("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
  });
  if (!response.ok) {
    throw new ApiError(response.status, "Logout failed. Please try again.");
  }
}

/** Current session user from the DB-backed guard, or null when signed out. */
export async function fetchCurrentUser(
  fetchFn: FetchFn = fetch,
): Promise<PublicUser | null> {
  const response = await fetchFn("/api/me", {
    method: "GET",
    credentials: "same-origin",
  });
  if (response.status === 401) {
    return null;
  }
  const data = await parseJson(response);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      errorMessage(data, "Could not load your session."),
    );
  }
  return userFrom(data);
}
