import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const hashedPassword = await bcrypt.hash('password123', 10);

  await prisma.user.upsert({
    where:  { email: 'alice@test.com' },
    update: {},
    create: { email: 'alice@test.com', username: 'Alice', password: hashedPassword },
  });
  
  await prisma.user.upsert({
    where:  { email: 'bob@test.com' },
    update: {},
    create: { email: 'bob@test.com', username: 'Bob', password: hashedPassword },
  });
  
  console.log('✅ Base de données seedée avec succès (Alice & Bob)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    prisma.$disconnect();
  });
