import { NextResponse } from "next/server";
import Papa from "papaparse";
import { processImportBatch, type ImportRow } from "@/lib/importBatch";

const MAX_ROWS = 10000; // matches the limit stated in the Bulk Import page

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Expected multipart form data" }, { status: 400 });
  }

  const file = form.get("file");
  const submittedBy = form.get("submittedBy");
  const defaultClientAgency = form.get("clientAgency");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }
  if (typeof submittedBy !== "string" || !submittedBy.trim()) {
    return NextResponse.json({ error: "Missing submittedBy (operator identity)" }, { status: 400 });
  }

  const name = file.name.toLowerCase();
  if (!name.endsWith(".csv")) {
    return NextResponse.json(
      {
        error:
          ".xlsx/.xls (Excel) upload is not implemented yet — pending a decision on a safe Excel-parsing library. CSV is fully supported.",
      },
      { status: 400 }
    );
  }

  const text = await file.text();
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  if (parsed.errors.length > 0) {
    return NextResponse.json(
      { error: `CSV parse error: ${parsed.errors[0].message} (row ${parsed.errors[0].row})` },
      { status: 400 }
    );
  }

  const headerFields = (parsed.meta.fields ?? []).map((f) => f.trim().toLowerCase());
  if (!headerFields.includes("review_url") || !headerFields.includes("business_name")) {
    return NextResponse.json(
      { error: "CSV must have 'review_url' and 'business_name' columns" },
      { status: 400 }
    );
  }

  if (parsed.data.length > MAX_ROWS) {
    return NextResponse.json(
      { error: `File has ${parsed.data.length} rows, which exceeds the ${MAX_ROWS}-row limit` },
      { status: 400 }
    );
  }

  const rows: ImportRow[] = parsed.data
    .filter((r) => (r.review_url ?? "").trim())
    .map((r) => ({
      url: (r.review_url ?? "").trim(),
      businessName: (r.business_name ?? "").trim(),
      clientAgency: (r.client_agency ?? "").trim() || (typeof defaultClientAgency === "string" ? defaultClientAgency : null),
      notes: (r.notes ?? "").trim() || null,
    }));

  const missingBusinessName = rows.find((r) => !r.businessName);
  if (missingBusinessName) {
    return NextResponse.json(
      { error: `Row with URL "${missingBusinessName.url}" is missing a business_name` },
      { status: 400 }
    );
  }

  if (rows.length === 0) {
    return NextResponse.json({ error: "No data rows found in file" }, { status: 400 });
  }

  try {
    const result = await processImportBatch({
      sourceType: "csv",
      submittedBy: submittedBy.trim(),
      clientAgency: typeof defaultClientAgency === "string" ? defaultClientAgency.trim() || null : null,
      rows,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
