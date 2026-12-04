import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { Role, RoomStatus } from '@prisma/client';

export async function GET() {
  try {
    const user = await getCurrentUser();
    const isAdmin = user?.role === Role.ADMIN;

    const rooms = await prisma.room.findMany({
      orderBy: { code: 'asc' },
    });

    if (isAdmin) {
      return NextResponse.json(rooms);
    }

    // ซ่อน deviceKey และ mqttTopic จากผู้ใช้งานทั่วไป
    const publicRooms = rooms.map(({ deviceKey: _dk, mqttTopic: _mt, ...rest }) => rest);
    return NextResponse.json(publicRooms);
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถดึงข้อมูลห้องประชุมได้' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: 'ไม่มีสิทธิ์เข้าถึง (เฉพาะผู้ดูแลระบบ)' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      code,
      name,
      floor,
      description,
      capacity,
      amenities,
      status,
      mqttTopic,
      deviceKey,
      unlockDurationMs,
    } = body;

    if (!code || !name) {
      return NextResponse.json(
        { error: 'กรุณาระบุรหัสห้อง (Code) และชื่อห้อง' },
        { status: 400 }
      );
    }

    const normalizedCode = code.trim().toUpperCase();
    const generatedTopic =
      mqttTopic?.trim() || `cowork/${normalizedCode.toLowerCase()}/cmd`;
    const generatedKey =
      deviceKey?.trim() || `key-${normalizedCode.toLowerCase()}-${randomBytes(6).toString('hex')}`;

    const parsedAmenities = Array.isArray(amenities)
      ? amenities
      : typeof amenities === 'string' && amenities.trim()
      ? amenities
          .split(',')
          .map((item: string) => item.trim())
          .filter(Boolean)
      : [];

    const room = await prisma.room.create({
      data: {
        code: normalizedCode,
        name: name.trim(),
        floor: floor?.trim() || null,
        description: description?.trim() || null,
        capacity: Number(capacity) || 4,
        amenities: parsedAmenities,
        status: Object.values(RoomStatus).includes(status)
          ? status
          : RoomStatus.AVAILABLE,
        mqttTopic: generatedTopic,
        deviceKey: generatedKey,
        unlockDurationMs: Number(unlockDurationMs) || 5000,
      },
    });

    return NextResponse.json(room, { status: 201 });
  } catch (error) {
    const msg =
      error instanceof Error && error.message.includes('Unique constraint')
        ? 'รหัสห้อง หรือ MQTT Topic นี้มีอยู่ในระบบแล้ว'
        : 'ไม่สามารถสร้างห้องประชุมได้';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
