import { GoogleGenAI, type Interactions } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif", "image/bmp", "image/tiff"]);

const expenseSchema = {
  type: "object",
  properties: {
    vendor: { type: "string" },
    date: { type: "string", description: "YYYY-MM-DD when the receipt date is clear, otherwise an empty string" },
    currency: { type: "string" },
    receipt_total: { type: "number" },
    confidence: { type: "number", description: "A number from 0 to 1" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          quantity: { type: "number" },
          unit: { type: "string" },
          unit_price: { type: "number" },
          amount: { type: "number" },
          category: { type: "string" },
          note: { type: "string" }
        },
        required: ["description", "quantity", "unit", "unit_price", "amount", "category", "note"]
      }
    }
  },
  required: ["vendor", "date", "currency", "receipt_total", "confidence", "items"]
};

const extractionPrompt = `
You extract restaurant expenses from a receipt, invoice, uploaded document, or pasted receipt text.
Return only JSON matching the supplied schema. Do not include markdown or commentary.

Rules:
- Read every separate purchased expense line you can identify. A single receipt may produce many items.
- Do not invent products, quantities, prices, dates, or totals. Use an empty string or 0 when a value is not readable.
- Keep Turkish characters exactly as shown. Preserve the original description in Turkish when possible.
- Use YYYY-MM-DD for date when it is unambiguous. If the date is ambiguous, return an empty string.
- Use TRY for Turkish lira. Convert no currencies; preserve another currency code if clearly shown.
- amount is the line total, not a guessed unit price. Use quantity and unit_price only when readable.
- category should be a short practical restaurant category such as Gıda, İçecek, Temizlik, Personel, Kira, Fatura, Nakliye, or Genel.
- If the document is not a receipt, still extract clearly labeled expense lines and leave uncertain fields empty or 0.
`.trim();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function responseText(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const interaction = value as { output_text?: unknown; outputs?: unknown };
  if (typeof interaction.output_text === "string" && interaction.output_text.trim()) return interaction.output_text.trim();
  if (!Array.isArray(interaction.outputs)) return "";
  for (const output of [...interaction.outputs].reverse()) {
    if (!output || typeof output !== "object") continue;
    const item = output as { type?: unknown; text?: unknown; content?: unknown };
    if (item.type === "text" && typeof item.text === "string") return item.text.trim();
    if (Array.isArray(item.content)) {
      const text = item.content.find((content) => content && typeof content === "object" && (content as { type?: unknown }).type === "text") as { text?: unknown } | undefined;
      if (typeof text?.text === "string") return text.text.trim();
    }
  }
  return "";
}

function parseJson(text: string) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Yapay zekâ geçerli bir fiş sonucu döndürmedi.");
    return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
  }
}

function normalizeDraft(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("Fiş sonucu okunamadı.");
  const source = value as { vendor?: unknown; date?: unknown; currency?: unknown; receipt_total?: unknown; confidence?: unknown; items?: unknown };
  const rawItems = Array.isArray(source.items) ? source.items : [];
  const items = rawItems.slice(0, 100).map((item) => {
    const row = item && typeof item === "object" ? item as Record<string, unknown> : {};
    return {
      description: typeof row.description === "string" ? row.description.trim() : "",
      quantity: Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : 0,
      unit: typeof row.unit === "string" ? row.unit.trim() : "",
      unit_price: Number.isFinite(Number(row.unit_price)) ? Number(row.unit_price) : 0,
      amount: Number.isFinite(Number(row.amount)) ? Number(row.amount) : 0,
      category: typeof row.category === "string" && row.category.trim() ? row.category.trim() : "Genel",
      note: typeof row.note === "string" ? row.note.trim() : ""
    };
  }).filter((item) => item.description || item.amount > 0);

  return {
    vendor: typeof source.vendor === "string" ? source.vendor.trim() : "",
    date: typeof source.date === "string" ? source.date.trim() : "",
    currency: typeof source.currency === "string" ? source.currency.trim() : "TRY",
    receipt_total: Number.isFinite(Number(source.receipt_total)) ? Number(source.receipt_total) : 0,
    confidence: Math.min(1, Math.max(0, Number.isFinite(Number(source.confidence)) ? Number(source.confidence) : 0)),
    items
  };
}

function isRetryable(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /429|resource.?exhausted|rate.?limit|temporar/i.test(text);
}

function isModelUnavailable(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return /not.?found|no longer available|model.+unavailable|model.+not available/i.test(text);
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const requestedSlug = typeof form.get("restaurantSlug") === "string" ? String(form.get("restaurantSlug")) : null;
  const access = await authorizeRestaurantSession(requestedSlug, request, roleSets.expenseWrite);
  if (!access.ok) return restaurantAuthResponse(access);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Gemini API anahtarı ayarlanmadı." }, { status: 503 });

  const pastedText = typeof form.get("text") === "string" ? String(form.get("text")).trim() : "";
  const fileEntry = form.get("file");
  const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;
  if (!file && !pastedText) return NextResponse.json({ error: "Bir fiş fotoğrafı, dosya veya metin ekleyin." }, { status: 400 });
  if (file && file.size > MAX_FILE_BYTES) return NextResponse.json({ error: "Dosya 15 MB'dan küçük olmalı." }, { status: 413 });

  const content: Interactions.Content[] = [{ type: "text", text: extractionPrompt }];
  if (pastedText) content.push({ type: "text", text: `Pasted receipt text:\n${pastedText.slice(0, 100_000)}` });
  if (file) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = file.type || "application/octet-stream";
    if (acceptedImageTypes.has(mimeType)) {
      content.push({ type: "image", data: buffer.toString("base64"), mime_type: mimeType });
    } else if (mimeType === "application/pdf") {
      content.push({ type: "document", data: buffer.toString("base64"), mime_type: mimeType });
    } else if (mimeType === "text/plain" || mimeType === "text/csv" || /\.(txt|csv|json)$/i.test(file.name)) {
      content.push({ type: "text", text: `Uploaded file text (${file.name}):\n${buffer.toString("utf8").slice(0, 100_000)}` });
    } else {
      return NextResponse.json({ error: "Bu dosya türü desteklenmiyor. JPG, PNG, WEBP, PDF, TXT veya CSV kullanın." }, { status: 415 });
    }
  }

  // Keep the multimodal blocks inside one user input step. Passing the blocks
  // directly as `input` makes the API interpret `text`/`image` as timeline
  // steps instead of content blocks.
  const input: Interactions.UserInputStep[] = [{ type: "user_input", content }];

  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1" } });
  let interaction: unknown;
  const configuredModel = process.env.GEMINI_EXPENSE_MODEL?.trim() || "gemini-3.1-flash-lite";
  const models = Array.from(new Set([configuredModel, "gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-2.5-flash"]));
  let lastError: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        interaction = await ai.interactions.create({
          model,
          input,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: expenseSchema
          }
        });
        break;
      } catch (error) {
        lastError = error;
        if (isModelUnavailable(error)) break;
        if (attempt === 0 && isRetryable(error)) {
          await sleep(4000);
          continue;
        }
        console.error("Gemini expense parse failed", error);
        return NextResponse.json({ error: "Fiş okunamadı. Lütfen tekrar deneyin veya bilgileri elle girin." }, { status: 502 });
      }
    }
    if (interaction) break;
  }

  if (!interaction) {
    console.error("No configured Gemini expense model is available", lastError);
    return NextResponse.json({ error: "Fiş okuma modeli şu anda kullanılamıyor. GEMINI_EXPENSE_MODEL ayarını kontrol edin." }, { status: 502 });
  }
  const output = responseText(interaction);
  if (!output) return NextResponse.json({ error: "Fiş okunamadı. Lütfen daha net bir fotoğraf veya metin deneyin." }, { status: 502 });
  try {
    const draft = normalizeDraft(parseJson(output));
    if (draft.items.length === 0) return NextResponse.json({ error: "Fişte eklenebilecek bir harcama satırı bulunamadı." }, { status: 422 });
    return NextResponse.json({ draft });
  } catch (error) {
    console.error("Gemini expense parse result invalid", error);
    return NextResponse.json({ error: "Fiş sonucu çözümlenemedi. Lütfen tekrar deneyin." }, { status: 502 });
  }
}
