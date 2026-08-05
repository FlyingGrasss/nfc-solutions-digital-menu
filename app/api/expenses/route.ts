import { NextRequest, NextResponse } from "next/server";
import { authorizeRestaurantSession, restaurantAuthResponse, roleSets } from "@/lib/auth";
import { createExpense, deleteExpense, listExpenses, updateExpense } from "@/lib/store";
import type { ExpensePaymentType } from "@/lib/types";

const paymentTypes: ExpensePaymentType[] = ["cash", "card", "transfer", "other"];

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const access = await authorizeRestaurantSession(searchParams.get("restaurant"), request, roleSets.reports);
  if (!access.ok) return restaurantAuthResponse(access);
  const expenses = await listExpenses({
    day_date: searchParams.get("date") ?? undefined,
    startIso: searchParams.get("startIso") ?? undefined,
    endIso: searchParams.get("endIso") ?? undefined,
    restaurantSlug: access.session.restaurantSlug
  });
  return NextResponse.json({ expenses });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    date?: string;
    category?: string;
    description?: string;
    amount?: number;
    payment_type?: ExpensePaymentType;
    staff_name?: string | null;
    restaurantSlug?: string | null;
  };
  const amount = Number(body.amount);
  const paymentType = body.payment_type ?? "cash";
  if (!body.date || !body.category?.trim() || !Number.isFinite(amount) || amount <= 0 || !paymentTypes.includes(paymentType)) {
    return NextResponse.json({ error: "Tarih, kategori, ödeme türü ve geçerli tutar gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(body.restaurantSlug, request, roleSets.expenseWrite);
  if (!access.ok) return restaurantAuthResponse(access);
  const expense = await createExpense({
    day_date: body.date,
    category: body.category.trim(),
    description: body.description,
    amount,
    payment_type: paymentType,
    staff_name: access.session.name,
    restaurantSlug: access.session.restaurantSlug
  });
  return NextResponse.json({ expense }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const body = (await request.json()) as {
    id?: string;
    category?: string;
    description?: string;
    amount?: number;
    payment_type?: ExpensePaymentType;
    staff_name?: string | null;
  };
  const amount = Number(body.amount);
  const paymentType = body.payment_type ?? "cash";
  if (!body.id || !body.category?.trim() || !Number.isFinite(amount) || amount <= 0 || !paymentTypes.includes(paymentType)) {
    return NextResponse.json({ error: "Harcama id, kategori, ödeme türü ve geçerli tutar gerekli." }, { status: 400 });
  }
  const access = await authorizeRestaurantSession(undefined, request, roleSets.expenseWrite);
  if (!access.ok) return restaurantAuthResponse(access);
  const expense = await updateExpense(body.id, {
    category: body.category.trim(),
    description: body.description,
    amount,
    payment_type: paymentType,
    staff_name: access.session.name
  }, access.session.restaurantSlug);
  return NextResponse.json({ expense });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Harcama id gerekli." }, { status: 400 });
  const access = await authorizeRestaurantSession(undefined, request, roleSets.expenseWrite);
  if (!access.ok) return restaurantAuthResponse(access);
  await deleteExpense(id, access.session.name, access.session.restaurantSlug);
  return NextResponse.json({ ok: true });
}
