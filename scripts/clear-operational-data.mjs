import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const pool = new Pool({
  connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL,
  max: 1
});
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  const deleted = await prisma.$transaction(async (tx) => ({
    orders: (await tx.order.deleteMany()).count,
    operationLogs: (await tx.operationLog.deleteMany()).count,
    expenses: (await tx.expense.deleteMany()).count,
    dayClosures: (await tx.dayClosure.deleteMany()).count,
    dailySessions: (await tx.dailySession.deleteMany()).count,
    tableGroups: (await tx.tableGroup.deleteMany()).count,
    pushSubscriptions: (await tx.pushSubscription.deleteMany()).count,
    stockItems: (await tx.stockItem.deleteMany()).count
  }));
  console.log(JSON.stringify(deleted, null, 2));
}

try {
  await main();
} finally {
  await prisma.$disconnect();
  await pool.end();
}
