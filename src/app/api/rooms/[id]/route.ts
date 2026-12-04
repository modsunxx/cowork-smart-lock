import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Role, RoomStatus } from '@prisma/client';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: 'ไม่มีสิทธิ์เข้าถึง (เฉพาะผู้ดูแลระบบ)' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.room.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'ไม่พบห้องประชุม' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};

    if (typeof body.name === 'string' && body.name.trim()) {
      updateData.name = body.name.trim();
    }
    if (typeof body.floor === 'string') {
      updateData.floor = body.floor.trim() || null;
    }
    if (typeof body.description === 'string') {
      updateData.description = body.description.trim() || null;
    }
    if (body.capacity !== undefined) {
      updateData.capacity = Number(body.capacity) || existing.capacity;
    }
    if (body.unlockDurationMs !== undefined) {
      updateData.unlockDurationMs = Number(body.unlockDurationMs) || existing.unlockDurationMs;
    }
    if (typeof body.mqttTopic === 'string' && body.mqttTopic.trim()) {
      updateData.mqttTopic = body.mqttTopic.trim();
    }
    if (body.status && Object.values(RoomStatus).includes(body.status)) {
      updateData.status = body.status;
    }
    if (body.regenerateKey) {
      updateData.deviceKey = `key-${existing.code.toLowerCase()}-${randomBytes(6).toString('hex')}`;
    }

    const updated = await prisma.room.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถอัปเดตข้อมูลห้องได้' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: 'ไม่มีสิทธิ์เข้าถึง (เฉพาะผู้ดูแลระบบ)' },
        { status: 403 }
      );
    }

    const { id } = await params;
    await prisma.room.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถลบห้องประชุมได้' },
      { status: 500 }
    );
  }
}
