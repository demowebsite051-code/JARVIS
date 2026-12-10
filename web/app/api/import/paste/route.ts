import { NextResponse } from "next/server";
import { processImportBatch, MAX_ROWS_PER_BATCH, type ImportRow } from "@/lib/importBatch";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  if (!body || typeof body.urlsText !== "string") {
    return NextResponse.json(
      { error: "Missing urlsText" },
      { status: 400 }
    );
  }

  const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
  if (!businessName) {
    return NextResponse.json(
      {
        error:
          "Business name is required for pasted URLs — there is no automated way to detect a business name from a link, so every row needs one.",
      },
      { status: 400 }
    );
  }

  const submittedBy = typeof body.submittedBy === "string" && body.submittedBy.trim()
    ? body.submittedBy.trim()
    : null;
  if (!submittedBy) {
    return NextResponse.json({ error: "Missing submittedBy (operator identity)" }, { status: 400 });
  }

  const clientAgency = typeof body.clientAgency === "string" && body.clientAgency.trim()
    ? body.clientAgency.trim()
    : null;

  const lines = body.urlsText
    .split("\n")
    .map((l: string) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return NextResponse.json({ error: "No URLs provided" }, { status: 400 });
  }
  if (lines.length > MAX_ROWS_PER_BATCH) {
    return NextResponse.json(
      { error: `${lines.length} URLs exceeds the ${MAX_ROWS_PER_BATCH}-per-batch limit. Split into multiple imports.` },
      { status: 400 }
    );
  }

  const rows: ImportRow[] = lines.map((url: string) => ({
    url,
    businessName,
    clientAgency,
  }));

  try {
    const result = await processImportBatch({
      sourceType: "paste",
      submittedBy,
      clientAgency,
      rows,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
