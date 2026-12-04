import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BookingStatus, Role } from '@prisma/client';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) {
      return NextResponse.json({ error: 'ไม่พบรายการจอง' }, { status: 404 });
    }

    const isOwner = booking.userId === user.id;
    const isAdmin = user.role === Role.ADMIN;

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'ไม่มีสิทธิ์แก้ไขรายการจองนี้' },
        { status: 403 }
      );
    }

    if (booking.status === BookingStatus.CANCELLED) {
      return NextResponse.json(
        { error: 'รายการจองนี้ถูกยกเลิกไปแล้ว' },
        { status: 400 }
      );
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledReason:
          body.cancelledReason?.trim() ||
          (isAdmin && !isOwner
            ? `ยกเลิกโดยผู้ดูแลระบบ (${user.fullName})`
            : 'ยกเลิกโดยผู้จอง'),
      },
      include: { room: true },
    });

    return NextResponse.json(updated);
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถยกเลิกการจองได้' },
      { status: 500 }
    );
  }
}
