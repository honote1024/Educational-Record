import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { getDb } from '@/db';
import { userState } from '@/db/schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: '認証が必要です' }, { status: 401 });

  const row = await getDb().query.userState.findFirst({
    where: eq(userState.userId, user.userId),
  });
  return NextResponse.json({ state: row ? JSON.parse(row.payload) : null, updatedAt: row?.updatedAt ?? null });
}

export async function PUT(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: '認証が必要です' }, { status: 401 });

  const raw = await request.text();
  if (raw.length > 2_000_000) return NextResponse.json({ error: 'データが大きすぎます' }, { status: 413 });
  let state: unknown;
  try {
    state = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'JSON形式が正しくありません' }, { status: 400 });
  }
  if (!state || typeof state !== 'object') return NextResponse.json({ error: '保存データが正しくありません' }, { status: 400 });

  const updatedAt = new Date().toISOString();
  await getDb().insert(userState).values({ userId: user.userId, payload: JSON.stringify(state), updatedAt }).onConflictDoUpdate({
    target: userState.userId,
    set: { payload: JSON.stringify(state), updatedAt },
  });
  return NextResponse.json({ ok: true, updatedAt });
}
