import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Role } from '@prisma/client';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    }

    const isAdmin = user.role === Role.ADMIN;

    const logs = await prisma.accessLog.findMany({
      where: isAdmin
        ? {}
        : {
            OR: [{ userId: user.id }, { booking: { userId: user.id } }],
          },
      include: {
        room: true,
        user: { select: { id: true, fullName: true, email: true } },
        booking: { select: { id: true, bookingCode: true } },
      },
      orderBy: { timestamp: 'desc' },
      take: isAdmin ? 50 : 20,
    });

    return NextResponse.json(logs);
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถดึงประวัติการเข้าห้องได้' },
      { status: 500 }
    );
  }
}
