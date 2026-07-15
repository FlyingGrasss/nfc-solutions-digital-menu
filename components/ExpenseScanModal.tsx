"use client";

import { Camera, Clipboard, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { type ClipboardEvent, useState } from "react";
import { toast } from "react-hot-toast";
import type { Expense, ExpenseCategory, ExpensePaymentType } from "@/lib/types";

type ParsedExpenseItem = {
  id: string;
  description: string;
  amount: number;
  category: string;
  note: string;
  payment_type: ExpensePaymentType;
};

type ParsedExpenseDraft = {
  vendor: string;
  date: string;
  currency: string;
  receipt_total: number;
  confidence: number;
  items: ParsedExpenseItem[];
};

type ExpenseScanModalProps = {
  restaurantSlug: string;
  defaultDate: string;
  categories: ExpenseCategory[];
  onClose: () => void;
  onOptimistic: (expenses: Expense[]) => void;
  onCommitted: (optimisticIds: string[], expenses: Expense[]) => void;
  onRollback: (optimisticIds: string[]) => void;
};

const paymentTypes: Array<{ value: ExpensePaymentType; label: string }> = [
  { value: "cash", label: "Nakit" },
  { value: "card", label: "Kart" },
  { value: "transfer", label: "Havale" },
  { value: "other", label: "Diğer" }
];

function newItem(overrides: Partial<ParsedExpenseItem> = {}): ParsedExpenseItem {
  return {
    id: `draft:${Date.now()}:${Math.random().toString(36).slice(2)}`,
    description: "",
    amount: 0,
    category: "Genel",
    note: "",
    payment_type: "cash",
    ...overrides
  };
}

export default function ExpenseScanModal({ restaurantSlug, defaultDate, categories, onClose, onOptimistic, onCommitted, onRollback }: ExpenseScanModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<ParsedExpenseDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectFile = (nextFile: File | null) => {
    setFile(nextFile);
    setDraft(null);
  };

  const handlePaste = (event: ClipboardEvent<HTMLElement>) => {
    const image = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"));
    const pastedFile = image?.getAsFile();
    if (!pastedFile) return;
    event.preventDefault();
    selectFile(pastedFile);
  };

  const readClipboardImage = async () => {
    if (!navigator.clipboard?.read) {
      toast.error("Panodan resim almak için Ctrl+V kullanın.");
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const mimeType = item.types.find((type) => type.startsWith("image/"));
        if (!mimeType) continue;
        const blob = await item.getType(mimeType);
        const extension = mimeType.split("/")[1]?.replace("jpeg", "jpg") || "png";
        selectFile(new File([blob], `panodan-fis.${extension}`, { type: mimeType }));
        return;
      }
      toast.error("Panoda kullanılabilir bir resim bulunamadı.");
    } catch {
      toast.error("Panoya erişilemedi. Ctrl+V ile resmi bu pencereye yapıştırabilirsiniz.");
    }
  };

  const parseReceipt = async () => {
    if (!file && !text.trim()) {
      toast.error("Bir fiş fotoğrafı, dosya veya metin ekleyin.");
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.set("restaurantSlug", restaurantSlug);
      if (file) form.set("file", file);
      if (text.trim()) form.set("text", text.trim());
      const response = await fetch("/api/expenses/parse", { method: "POST", body: form });
      const payload = (await response.json().catch(() => ({}))) as { draft?: Omit<ParsedExpenseDraft, "items"> & { items: Array<Omit<ParsedExpenseItem, "id" | "payment_type">> }; error?: string };
      if (!response.ok || !payload.draft) throw new Error(payload.error ?? "Fiş okunamadı.");
      setDraft({
        ...payload.draft,
        date: /^\d{4}-\d{2}-\d{2}$/.test(payload.draft.date) ? payload.draft.date : defaultDate,
        items: payload.draft.items.map((item) => newItem(item))
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Fiş okunamadı.");
    } finally {
      setLoading(false);
    }
  };

  const updateItem = (id: string, patch: Partial<ParsedExpenseItem>) => {
    setDraft((current) => current ? { ...current, items: current.items.map((item) => item.id === id ? { ...item, ...patch } : item) } : current);
  };

  const saveDraft = async () => {
    if (!draft) return;
    const items = draft.items.filter((item) => item.description.trim() && Number(item.amount) > 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || items.length === 0) {
      toast.error("Her satır için tarih, açıklama ve geçerli tutar gerekli.");
      return;
    }
    const optimisticIds = items.map((_, index) => `optimistic:expense-ai:${Date.now()}:${index}`);
    const optimisticExpenses: Expense[] = items.map((item, index) => ({
      id: optimisticIds[index],
      day_date: draft.date,
      category: item.category.trim() || "Genel",
      description: [item.description.trim(), item.note.trim() ? `Not: ${item.note.trim()}` : ""].filter(Boolean).join(" · "),
      amount: Number(item.amount),
      payment_type: item.payment_type,
      staff_name: "Siz",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }));
    onOptimistic(optimisticExpenses);
    setSaving(true);
    try {
      const response = await fetch("/api/expenses/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantSlug,
          expenses: optimisticExpenses.map((expense) => ({
            date: expense.day_date,
            category: expense.category,
            description: expense.description,
            amount: expense.amount,
            payment_type: expense.payment_type
          }))
        })
      });
      const payload = (await response.json().catch(() => ({}))) as { expenses?: Expense[]; error?: string };
      if (!response.ok || !payload.expenses) throw new Error(payload.error ?? "Harcamalar eklenemedi.");
      onCommitted(optimisticIds, payload.expenses);
      onClose();
    } catch (error) {
      onRollback(optimisticIds);
      toast.error(error instanceof Error ? error.message : "Harcamalar eklenemedi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 sm:items-center sm:p-4">
      <button className="absolute inset-0 cursor-default" onClick={onClose} aria-label="Kapat" />
      <article onPaste={handlePaste} className="relative max-h-[94vh] w-full overflow-y-auto rounded-t-3xl bg-card shadow-2xl sm:max-w-3xl sm:rounded-3xl">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-card/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl font-bold text-primary">Fişten harcama oku</h2>
            <p className="mt-1 text-xs text-muted-foreground">Sonuçlar kaydedilmeden önce düzenlenebilir.</p>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary" aria-label="Kapat"><X className="h-5 w-5" /></button>
        </header>

        <div className="space-y-4 p-5">
          {!draft ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-4 text-center transition hover:bg-primary/10">
                  <Upload className="h-6 w-6 text-primary" />
                  <span className="text-sm font-bold">Dosya seç</span>
                  <span className="text-xs text-muted-foreground">JPG, PNG, WEBP, PDF, TXT veya CSV</span>
                  <input type="file" accept="image/*,.pdf,.txt,.csv,.json" className="sr-only" onChange={(event) => selectFile(event.target.files?.[0] ?? null)} />
                </label>
                <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-4 text-center transition hover:bg-primary/10">
                  <Camera className="h-6 w-6 text-primary" />
                  <span className="text-sm font-bold">Kamerayı aç</span>
                  <span className="text-xs text-muted-foreground">Telefon kamerasıyla fişi çek</span>
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => selectFile(event.target.files?.[0] ?? null)} />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={readClipboardImage} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-bold transition hover:border-primary hover:text-primary">
                  <Clipboard className="h-4 w-4" /> Panodan al
                </button>
                <p className="text-xs text-muted-foreground">Resmi bu pencereye de yapıştırabilirsiniz: Ctrl+V</p>
              </div>
              {file ? <p className="text-xs font-semibold text-primary">Seçilen dosya: {file.name}</p> : null}
              <div className="grid gap-1.5">
                <label htmlFor="expense-scan-text" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Veya fiş metnini yapıştır</label>
                <textarea id="expense-scan-text" value={text} onChange={(event) => setText(event.target.value)} rows={7} placeholder="Tarih, açıklama, tutar... veya resmi buraya yapıştırın" className="resize-y rounded-2xl border border-border bg-background p-3 text-sm outline-none focus:border-primary" />
              </div>
              <button onClick={parseReceipt} disabled={loading} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {loading ? "Okunuyor..." : "Fişi oku"}
              </button>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-secondary/60 p-4">
                <div className="min-w-40 flex-1"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">İşletme</p><p className="font-bold">{draft.vendor || "Belirtilmedi"}</p></div>
                <label className="grid gap-1 text-xs font-bold"><span>Tarih</span><input type="date" value={draft.date} onChange={(event) => setDraft((current) => current ? { ...current, date: event.target.value } : current)} className="h-9 rounded-lg border border-border bg-background px-2 font-normal" /></label>
                <div className="text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Fiş toplamı</p><p className="font-extrabold text-primary">{draft.receipt_total.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {draft.currency || "TRY"}</p></div>
              </div>
              <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold">{draft.items.length} harcama satırı</p><span className="text-xs text-muted-foreground">Güven: %{Math.round(draft.confidence * 100)}</span></div>
              <div className="space-y-3">
                {draft.items.map((item) => (
                  <div key={item.id} className="grid gap-2 rounded-2xl border border-border bg-background p-3 md:grid-cols-[minmax(0,1fr)_150px_140px_auto]">
                    <div className="grid gap-2">
                      <input value={item.description} onChange={(event) => updateItem(item.id, { description: event.target.value })} placeholder="Açıklama" className="h-10 rounded-lg border border-border bg-card px-3 text-sm" />
                      <div className="grid gap-2 sm:grid-cols-2"><input list="expense-scan-categories" value={item.category} onChange={(event) => updateItem(item.id, { category: event.target.value })} placeholder="Kategori" className="h-9 rounded-lg border border-border bg-card px-3 text-xs" /><input value={item.note} onChange={(event) => updateItem(item.id, { note: event.target.value })} placeholder="Not" className="h-9 rounded-lg border border-border bg-card px-3 text-xs" /></div>
                    </div>
                    <input value={item.amount || ""} onChange={(event) => updateItem(item.id, { amount: Number(event.target.value.replace(",", ".")) || 0 })} placeholder="Tutar" inputMode="decimal" className="h-10 rounded-lg border border-border bg-card px-3 text-sm" />
                    <select value={item.payment_type} onChange={(event) => updateItem(item.id, { payment_type: event.target.value as ExpensePaymentType })} className="h-10 rounded-lg border border-border bg-card px-3 text-sm">{paymentTypes.map((paymentType) => <option key={paymentType.value} value={paymentType.value}>{paymentType.label}</option>)}</select>
                    <button onClick={() => setDraft((current) => current ? { ...current, items: current.items.filter((row) => row.id !== item.id) } : current)} className="flex h-10 w-10 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10" aria-label="Satırı sil"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
              <datalist id="expense-scan-categories">{[{ name: "Genel" }, ...categories].map((category) => <option key={category.name} value={category.name} />)}</datalist>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setDraft((current) => current ? { ...current, items: [...current.items, newItem()] } : current)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-secondary px-3 text-xs font-bold"><Plus className="h-4 w-4" /> Satır ekle</button>
                <button onClick={() => setDraft(null)} className="h-10 rounded-xl px-3 text-xs font-bold text-muted-foreground hover:bg-secondary">Başa dön</button>
                <button onClick={saveDraft} disabled={saving} className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{saving ? "Kaydediliyor..." : "Harcamaları ekle"}</button>
              </div>
            </>
          )}
        </div>
      </article>
    </div>
  );
}
