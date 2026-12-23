export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | null
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const apiBaseUrl = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new ApiError(
        "Cannot reach the ClinicFlow API. Check that the backend is running, VITE_API_URL is correct, and the API allows this frontend origin.",
        null
      );
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;
  const isJson = response.headers.get("content-type")?.includes("application/json");
  const result = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    throw new ApiError(
      result?.error ??
        `ClinicFlow API returned an unexpected response (HTTP ${response.status}). Check the API URL.`,
      response.status
    );
  }
  if (!isJson || result === null) {
    throw new ApiError("ClinicFlow API returned an invalid response. Check the API URL.", response.status);
  }
  return result as T;
}

export function formatEtb(amount: number) {
  return new Intl.NumberFormat("en-ET", {
    style: "currency",
    currency: "ETB",
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

export function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("en-ET", { dateStyle: "medium" }).format(new Date(value));
}

export function formatDateTime(value: string | Date) {
  return new Intl.DateTimeFormat("en-ET", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
