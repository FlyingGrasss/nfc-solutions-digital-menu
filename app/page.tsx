import { cookies } from "next/headers";
import { MenuApp } from "@/components/MenuApp";
import { tableCookieName, verifyTableToken } from "@/lib/auth";

export default async function HomePage({
  searchParams
}: {
  searchParams: Promise<{ table?: string | string[] }>;
}) {
  const resolvedSearchParams = await searchParams;
  const rawTable = Array.isArray(resolvedSearchParams.table) ? resolvedSearchParams.table[0] : resolvedSearchParams.table;
  const table = rawTable?.trim() || undefined;

  let canOrder = false;
  if (table) {
    const jar = await cookies();
    const token = jar.get(tableCookieName)?.value;
    const verifiedTable = verifyTableToken(token);
    if (verifiedTable === table) {
      canOrder = true;
    }
  }

  return <MenuApp initialTable={table} canOrder={canOrder} />;
}
