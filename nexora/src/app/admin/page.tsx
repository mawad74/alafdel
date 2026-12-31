import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { createClientAction, logoutAction, toggleClientAction, updateClientAction } from '@/lib/actions';

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'SUPER_ADMIN') redirect('/dashboard');
  const tenants = await prisma.tenant.findMany({
    include: { users: { where: { role: 'CLIENT' }, take: 1 }, _count: { select: { sites: true } } },
    orderBy: { createdAt: 'desc' }
  });
  const totalSites = tenants.reduce((sum, tenant) => sum + tenant._count.sites, 0);
  return <main className="min-h-screen bg-[#07111f] p-5 md:p-10"><div className="mx-auto max-w-7xl">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6"><div><p className="text-sm text-emerald-300">NEXORA / الإدارة العليا</p><h1 className="mt-2 text-3xl font-black">لوحة مدير المنصة</h1><p className="mt-2 text-sm text-slate-400">مرحباً {user.name} — إدارة العملاء والمواقع والحسابات.</p></div><form action={logoutAction}><button className="rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5">تسجيل الخروج</button></form></header>
    <section className="mt-8 grid gap-4 sm:grid-cols-3"><Metric label="إجمالي العملاء" value={tenants.length}/><Metric label="الحسابات النشطة" value={tenants.filter(t=>t.status==='ACTIVE').length}/><Metric label="المواقع المسجلة" value={totalSites}/></section>
    <section className="mt-8 grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
      <div className="h-fit rounded-2xl border border-white/10 bg-[#0d1b2d] p-6"><h2 className="text-xl font-bold">إنشاء حساب عميل</h2><p className="mt-2 text-sm text-slate-400">أنشئ بيانات الدخول وحدد عدد المواقع المسموح بها.</p><form action={createClientAction} className="mt-6 space-y-4"><Field label="اسم العميل" name="name"/><Field label="البريد الإلكتروني" name="email" type="email"/><Field label="كلمة المرور المؤقتة (12 حرفاً على الأقل)" name="password" type="password"/><label className="block text-sm text-slate-300">حد المواقع<input name="siteLimit" type="number" min="1" max="20" defaultValue="2" required className="field"/></label><button className="w-full rounded-xl bg-emerald-400 px-4 py-3 font-bold text-[#07111f] hover:bg-emerald-300">إنشاء حساب العميل</button></form></div>
      <div className="rounded-2xl border border-white/10 bg-[#0d1b2d] p-6"><div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">إدارة العملاء</h2><span className="text-xs text-slate-400">{tenants.length} حساب</span></div><div className="mt-5 space-y-4">{tenants.length===0?<p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">لا يوجد عملاء حتى الآن.</p>:tenants.map(t=><article key={t.id} className="rounded-xl border border-white/10 bg-[#091625] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="font-bold">{t.name}</div><div className="mt-1 text-xs text-slate-400">{t.users[0]?.email ?? 'لا يوجد مستخدم عميل'} · المواقع {t._count.sites}/{t.siteLimit}</div><span className={`mt-2 inline-block text-xs ${t.status==='ACTIVE'?'text-emerald-300':'text-red-300'}`}>{t.status==='ACTIVE'?'نشط':'موقوف'}</span></div><form action={toggleClientAction}><input type="hidden" name="tenantId" value={t.id}/><button className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:bg-white/5">{t.status==='ACTIVE'?'إيقاف الحساب':'إعادة التفعيل'}</button></form></div>
        <details className="mt-4 border-t border-white/10 pt-3"><summary className="cursor-pointer text-sm font-semibold text-emerald-300">تعديل بيانات العميل</summary><form action={updateClientAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_150px_auto] sm:items-end"><input type="hidden" name="tenantId" value={t.id}/><label className="text-xs text-slate-400">اسم العميل<input className="field" name="name" defaultValue={t.name} minLength={2} required/></label><label className="text-xs text-slate-400">حد المواقع<input className="field" name="siteLimit" type="number" min={Math.max(1,t._count.sites)} max="20" defaultValue={t.siteLimit} required/></label><button className="rounded-xl border border-emerald-400/40 px-4 py-3 text-sm text-emerald-300 hover:bg-emerald-400/10">حفظ التعديلات</button></form></details>
      </article>)}</div></div>
    </section><p className="mt-8 text-center text-xs text-slate-600">NEXORA © 2026 · إدارة العملاء</p></div></main>;
}
function Metric({label,value}:{label:string,value:number}) { return <div className="rounded-2xl border border-white/10 bg-[#0d1b2d] p-5"><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-3xl font-black text-emerald-300">{value}</p></div> }
function Field({label,name,type='text'}:{label:string,name:string,type?:string}) { return <label className="block text-sm text-slate-300">{label}<input name={name} type={type} required className="field"/></label> }
