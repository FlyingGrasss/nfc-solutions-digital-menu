import { MenuApp } from "@/components/MenuApp";

export default async function HomePage({
  searchParams
}: {
  searchParams: Promise<{ table?: string | string[] }>;
}) {
  const resolvedSearchParams = await searchParams;
  const rawTable = Array.isArray(resolvedSearchParams.table) ? resolvedSearchParams.table[0] : resolvedSearchParams.table;
  const table = rawTable?.trim() || undefined;
  return <MenuApp initialTable={table} />;
}
