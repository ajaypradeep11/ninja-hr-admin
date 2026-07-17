import { NextRequest, NextResponse } from "next/server";

const API_BASE = (process.env.NINJA_HR_API_URL ?? "http://localhost:4000/api/v1").replace(/\/$/, "");

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const target = new URL(`${API_BASE}/${path.join("/")}`);
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));

  const headers = new Headers({ Accept: "application/json" });
  const internalKey = process.env.NINJA_HR_INTERNAL_KEY;
  const platformKey = process.env.NINJA_HR_PLATFORM_KEY;
  const actorId = process.env.NINJA_HR_ACTOR_ID;
  if (internalKey) headers.set("x-internal-key", internalKey);
  // The platform key is a distinct secret from the internal key — it must never
  // fall back to it, or the backend's second lock on the cross-tenant
  // platform-admin routes would be satisfied by the widely-shared internal key.
  if (path[0] === "platform-admin" && platformKey) headers.set("x-platform-admin-key", platformKey);
  if (actorId) headers.set("x-actor-id", actorId);
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);

  const hasBody = !["GET", "HEAD"].includes(request.method);
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.text() : undefined,
      cache: "no-store",
    });
    const body = await response.arrayBuffer();
    return new NextResponse(body, {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch {
    return NextResponse.json(
      { message: "NinjaHR API is unavailable", code: "API_UNAVAILABLE" },
      { status: 503 },
    );
  }
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
