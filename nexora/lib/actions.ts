'use server';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { createSession, destroySession, getCurrentUser } from '@/lib/session';
import { UserRole } from '@prisma/client';

export async function loginAction(formData: FormData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== 'ACTIVE' || !(await bcrypt.compare(password, user.passwordHash))) redirect('/login?error=invalid');
  await createSession(user.id);
  redirect(user.role === 'SUPER_ADMIN' ? '/admin' : '/dashboard');
}
export async function logoutAction() { await destroySession(); redirect('/login'); }
export async function createClientAction(formData: FormData) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== UserRole.SUPER_ADMIN) throw new Error('غير مصرح');
  const name = String(formData.get('name') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  const siteLimit = Math.min(20, Math.max(1, Number(formData.get('siteLimit') || 2)));
  if (name.length < 2 || !email.includes('@') || password.length < 12) throw new Error('راجع البيانات: كلمة المرور يجب ألا تقل عن 12 حرفاً.');
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 6)}`;
  await prisma.tenant.create({ data: { name, slug, siteLimit, users: { create: { name, email, passwordHash: await bcrypt.hash(password, 12), role: UserRole.CLIENT } } } });
  await prisma.auditLog.create({ data: { actorId: actor.id, action: 'CLIENT_CREATED', target: email, details: { siteLimit } } });
  revalidatePath('/admin');
}
export async function toggleClientAction(formData: FormData) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== UserRole.SUPER_ADMIN) throw new Error('غير مصرح');
  const tenantId = String(formData.get('tenantId') || '');
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant) throw new Error('العميل غير موجود');
  const status = tenant.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  await prisma.tenant.update({ where: { id: tenantId }, data: { status } });
  await prisma.user.updateMany({ where: { tenantId }, data: { status } });
  await prisma.auditLog.create({ data: { actorId: actor.id, action: 'CLIENT_STATUS_CHANGED', target: tenantId, details: { status } } });
  revalidatePath('/admin');
}


export async function updateClientAction(formData: FormData) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== UserRole.SUPER_ADMIN) throw new Error('غير مصرح');
  const tenantId = String(formData.get('tenantId') || '');
  const name = String(formData.get('name') || '').trim();
  const siteLimit = Number(formData.get('siteLimit'));
  if (!tenantId || name.length < 2 || !Number.isInteger(siteLimit) || siteLimit < 1 || siteLimit > 20) throw new Error('بيانات العميل غير صحيحة');
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, include: { users: { where: { role: UserRole.CLIENT }, take: 1 } } });
  if (!tenant) throw new Error('العميل غير موجود');
  const currentSites = await prisma.website.count({ where: { tenantId } });
  if (siteLimit < currentSites) throw new Error(`لا يمكن تقليل الحد عن عدد المواقع الحالي (${currentSites})`);
  await prisma.$transaction([
    prisma.tenant.update({ where: { id: tenantId }, data: { name, siteLimit } }),
    ...(tenant.users[0] ? [prisma.user.update({ where: { id: tenant.users[0].id }, data: { name } })] : [])
  ]);
  await prisma.auditLog.create({ data: { actorId: actor.id, action: 'CLIENT_UPDATED', target: tenantId, details: { name, siteLimit } } });
  revalidatePath('/admin');
}

export async function createWebsiteAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || user.role !== UserRole.CLIENT || user.status !== 'ACTIVE' || !user.tenantId || user.tenant?.status !== 'ACTIVE') throw new Error('غير مصرح');
  const name = String(formData.get('name') || '').trim();
  let domain = String(formData.get('domain') || '').trim().toLowerCase();
  domain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '').split('/')[0];
  if (name.length < 2 || !/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) throw new Error('أدخل اسم الموقع ودومين صحيحاً');
  const [count, duplicate] = await Promise.all([
    prisma.website.count({ where: { tenantId: user.tenantId } }),
    prisma.website.findUnique({ where: { tenantId_domain: { tenantId: user.tenantId, domain } } })
  ]);
  if (duplicate) throw new Error('هذا الدومين مضاف بالفعل');
  if (count >= (user.tenant?.siteLimit ?? 0)) throw new Error('وصلت إلى الحد المسموح من المواقع');
  const site = await prisma.website.create({ data: { name, domain, tenantId: user.tenantId } });
  await prisma.auditLog.create({ data: { actorId: user.id, action: 'WEBSITE_CREATED', target: site.id, details: { domain } } });
  revalidatePath('/dashboard');
}
