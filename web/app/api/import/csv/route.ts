import { NextResponse } from "next/server";
import Papa from "papaparse";
import xlsx from "node-xlsx";
import { processImportBatch, MAX_ROWS_PER_BATCH as MAX_ROWS, type ImportRow } from "@/lib/importBatch";

// Parses either file type down to the same shape: a header row (lowercased,
// trimmed) plus an array of plain-object rows keyed by that header.
async function parseFile(
  file: File
): Promise<{ rows: Record<string, string>[]; error: string | null }> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
    });
    if (parsed.errors.length > 0) {
      return {
        rows: [],
        error: `CSV parse error: ${parsed.errors[0].message} (row ${parsed.errors[0].row})`,
      };
    }
    return { rows: parsed.data, error: null };
  }

  if (name.endsWith(".xlsx")) {
    const buffer = Buffer.from(await file.arrayBuffer());
    let sheets: { name: string; data: unknown[][] }[];
    try {
      sheets = xlsx.parse(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { rows: [], error: `Could not read .xlsx file: ${message}` };
    }
    const sheet = sheets[0];
    if (!sheet || sheet.data.length === 0) {
      return { rows: [], error: "The .xlsx file has no readable data in its first sheet" };
    }
    const header = sheet.data[0].map((h) => String(h ?? "").trim().toLowerCase());
    const rows = sheet.data.slice(1).map((line) => {
      const row: Record<string, string> = {};
      header.forEach((h, i) => {
        row[h] = line[i] == null ? "" : String(line[i]);
      });
      return row;
    });
    return { rows, error: null };
  }

  return {
    rows: [],
    error: "Only .csv and .xlsx files are supported",
  };
}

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

  const { rows: parsedRows, error: parseError } = await parseFile(file);
  if (parseError) {
    return NextResponse.json({ error: parseError }, { status: 400 });
  }

  const headerFields = Object.keys(parsedRows[0] ?? {});
  if (!headerFields.includes("review_url") || !headerFields.includes("business_name")) {
    return NextResponse.json(
      { error: "File must have 'review_url' and 'business_name' columns" },
      { status: 400 }
    );
  }

  if (parsedRows.length > MAX_ROWS) {
    return NextResponse.json(
      { error: `File has ${parsedRows.length} rows, which exceeds the ${MAX_ROWS}-row limit` },
      { status: 400 }
    );
  }

  const rows: ImportRow[] = parsedRows
    .filter((r) => (r.review_url ?? "").trim())
    .map((r) => ({
      url: (r.review_url ?? "").trim(),
      businessName: (r.business_name ?? "").trim(),
      clientAgency: (r.client_agency ?? "").trim() || (typeof defaultClientAgency === "string" ? defaultClientAgency : null),
      notes: (r.notes ?? "").trim() || null,
      // Optional: the client already has the review's text/metadata and is
      // supplying it directly, rather than asking JARVIS to retrieve it from
      // Google (see docs/reporting-feasibility-assessment.md, Option 2).
      reviewText: (r.review_text ?? "").trim() || null,
      reviewerName: (r.reviewer_name ?? "").trim() || null,
      reviewRating: (r.review_rating ?? "").trim() ? Number((r.review_rating ?? "").trim()) : null,
      reviewPostedAt: (r.review_date ?? "").trim() || null,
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
