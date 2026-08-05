import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { createExpense } from "@/lib/store";
import type { ExpensePaymentType } from "@/lib/types";

export const dynamic = "force-dynamic";

const paymentTypes: ExpensePaymentType[] = ["cash", "card", "transfer", "other"];

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    restaurantSlug?: string | null;
    expenses?: Array<{
      date?: string;
      category?: string;
      description?: string;
      amount?: number;
      payment_type?: ExpensePaymentType;
    }>;
  };
  const rows = body.expenses ?? [];
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 100) {
    return NextResponse.json({ error: "En az bir, en fazla 100 harcama gönderilebilir." }, { status: 400 });
  }
  const normalized = rows.map((row) => ({
    date: row.date?.trim() ?? "",
    category: row.category?.trim() ?? "",
    description: row.description?.trim() ?? "",
    amount: Number(row.amount),
    payment_type: row.payment_type ?? "cash"
  }));
  if (normalized.some((row) => !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !row.category || !Number.isFinite(row.amount) || row.amount <= 0 || !paymentTypes.includes(row.payment_type))) {
    return NextResponse.json({ error: "Her harcama için geçerli tarih, kategori, ödeme türü ve tutar gerekli." }, { status: 400 });
  }

  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.expenseWrite);
  if (!access.ok) return restaurantAuthResponse(access);
  try {
    const expenses = [];
    for (const row of normalized) {
      expenses.push(await createExpense({ day_date: row.date, category: row.category, description: row.description, amount: row.amount, payment_type: row.payment_type, staff_name: access.session.name, restaurantSlug: access.session.restaurantSlug }));
    }
    return NextResponse.json({ expenses }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Harcamalar eklenemedi." }, { status: 400 });
  }
}
