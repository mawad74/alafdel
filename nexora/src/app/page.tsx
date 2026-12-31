import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';
export default async function Home() { const user = await getCurrentUser(); redirect(user ? (user.role === 'SUPER_ADMIN' ? '/admin' : '/dashboard') : '/login'); }
