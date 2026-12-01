export class HttpError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export class UnsafeRuntimeRoleError extends Error {
  constructor() {
    super(
      "Production DATABASE_URL must use a restricted runtime role without database/role creation, replication, RLS bypass, administrative memberships, or ownership of tracker tables. Use separate migration credentials.",
    );
    this.name = "UnsafeRuntimeRoleError";
  }
}
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (
    ("code" in error && error.code === "23505") ||
    ("cause" in error && isUniqueViolation(error.cause))
  );
}
