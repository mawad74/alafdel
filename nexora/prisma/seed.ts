import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || 'NEXORA Administrator';
  if (!email || !password || password.length < 12) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (minimum 12 characters) in .env first.');
  await prisma.user.upsert({ where: { email }, update: { name, role: UserRole.SUPER_ADMIN, status: 'ACTIVE', passwordHash: await bcrypt.hash(password, 12) }, create: { name, email, role: UserRole.SUPER_ADMIN, passwordHash: await bcrypt.hash(password, 12) } });
  console.log(`Super Admin ready: ${email}`);
}
main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
