const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const orders = await prisma.order.findMany({
    orderBy: { created_at: 'desc' },
    take: 5
  });
  console.log(JSON.stringify(orders.map(o => ({ id: o.id, table: o.table_no, items: o.items })), null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
