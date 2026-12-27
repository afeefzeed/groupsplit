import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 4 * 1024 * 1024; // 4 MB

interface ScanBillResponse {
  title: string | null;
  amount: string | null;
  notes: string | null;
}

/**
 * Server-only endpoint that uses Gemini Vision to extract expense details
 * from a restaurant bill photo purely to prefill the Add Expense form.
 * The image is NEVER saved to storage or used as payment proof.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Bill scanning isn't enabled yet. Add GEMINI_API_KEY to your server environment variables.",
      },
      { status: 503 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please choose a bill image." }, { status: 400 });
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Only JPG, PNG, or WebP images are supported." },
      { status: 400 },
    );
  }

  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image must be smaller than 4 MB." },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64 = buffer.toString("base64");

    const prompt =
      'Read this restaurant or shop bill and return ONLY valid JSON with keys: "title" (short venue or meal name, max 40 chars, or null), "amount" (final payable total in LKR as plain digits like "4500.50", no commas or currency symbol, or null), "notes" (very short summary of key items/tax/service charge, max 160 chars, or null).';

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: file.type, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            response_mime_type: "application/json",
            temperature: 0.1,
          },
        }),
      },
    );

    if (!geminiRes.ok) {
      return NextResponse.json(
        { error: "Could not read the bill right now. Try entering it manually." },
        { status: 502 },
      );
    }

    const payload = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const parsed = JSON.parse(rawText) as Partial<ScanBillResponse>;

    const cleanedAmount =
      typeof parsed.amount === "string" || typeof parsed.amount === "number"
        ? String(parsed.amount).replace(/[^0-9.]/g, "")
        : null;

    const result: ScanBillResponse = {
      title:
        typeof parsed.title === "string" && parsed.title.trim().length > 0
          ? parsed.title.trim().slice(0, 60)
          : null,
      amount:
        cleanedAmount && /^\d+(?:\.\d{1,2})?$/.test(cleanedAmount)
          ? cleanedAmount
          : null,
      notes:
        typeof parsed.notes === "string" && parsed.notes.trim().length > 0
          ? parsed.notes.trim().slice(0, 200)
          : null,
    };

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Could not parse the bill details. Please try a clearer photo." },
      { status: 502 },
    );
  }
}
