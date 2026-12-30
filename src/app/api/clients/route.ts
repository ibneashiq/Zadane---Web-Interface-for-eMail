import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteSavedClient,
  isStorageConfigured,
  loadSavedClients,
  recordSavedClient,
} from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clientNameSchema = z.object({
  name: z.string().trim().min(2, "Client name must be at least 2 characters.").max(150),
});

export async function GET() {
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { clients: [], synced: false },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const clients = await loadSavedClients();
  return NextResponse.json(
    { clients, synced: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ clients: [], synced: false }, { status: 200 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = clientNameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid client name." },
      { status: 400 },
    );
  }

  try {
    const clients = await recordSavedClient(parsed.data.name);
    return NextResponse.json({ clients, synced: true }, { status: 200 });
  } catch (error) {
    console.error("[api/clients] Failed to save client name:", error);
    return NextResponse.json(
      { error: "Could not save client contact." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!isStorageConfigured()) {
    return NextResponse.json({ clients: [], synced: false }, { status: 200 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = clientNameSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid client name." },
      { status: 400 },
    );
  }

  try {
    const clients = await deleteSavedClient(parsed.data.name);
    return NextResponse.json({ clients, synced: true }, { status: 200 });
  } catch (error) {
    console.error("[api/clients] Failed to delete client name:", error);
    return NextResponse.json(
      { error: "Could not remove client contact." },
      { status: 500 },
    );
  }
}
