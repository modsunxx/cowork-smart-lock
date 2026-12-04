import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  AccessMethod,
  AccessStatus,
  BookingStatus,
  RoomStatus,
} from '@prisma/client';

export async function POST(req: Request) {
  try {
    const { roomId, roomCode, pin, deviceKey } = await req.json();
    const targetIdentifier = roomId || roomCode;

    if (!targetIdentifier || !pin || !deviceKey) {
      return NextResponse.json(
        { granted: false, error: 'Missing required fields' },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'ESP32-Device';

    // รองรับการส่งมาทั้ง roomId (cuid) หรือ roomCode (เช่น "RM-A01")
    const room = await prisma.room.findFirst({
      where: {
        OR: [{ id: targetIdentifier }, { code: targetIdentifier.toUpperCase() }],
      },
    });

    if (!room || room.deviceKey !== deviceKey) {
      return NextResponse.json(
        { granted: false, error: 'Invalid device credentials' },
        { status: 401 }
      );
    }

    const now = new Date();

    // อัปเดตสถานะออนไลน์ของบอร์ด ESP32 ทันทีที่มีการเชื่อมต่อเข้ามา
    await prisma.room.update({
      where: { id: room.id },
      data: {
        isOnline: true,
        lastHeartbeat: now,
      },
    });

    if (room.status !== RoomStatus.AVAILABLE) {
      await prisma.accessLog.create({
        data: {
          roomId: room.id,
          method: AccessMethod.KEYPAD_PIN,
          status: AccessStatus.DENIED,
          enteredPin: pin,
          ipAddress,
          detail: `Room is ${room.status}`,
        },
      });

      return NextResponse.json(
        { granted: false, error: `Room is ${room.status}` },
        { status: 403 }
      );
    }

    // อนุโลมให้เข้าห้องก่อนเวลาจองได้ 10 นาที (Grace Period)
    const graceTime = new Date(now.getTime() + 10 * 60 * 1000);

    const validBooking = await prisma.booking.findFirst({
      where: {
        roomId: room.id,
        pinCode: pin,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
        startTime: { lte: graceTime },
        endTime: { gte: now },
      },
    });

    await prisma.accessLog.create({
      data: {
        roomId: room.id,
        bookingId: validBooking?.id ?? null,
        userId: validBooking?.userId ?? null,
        method: AccessMethod.KEYPAD_PIN,
        status: validBooking ? AccessStatus.GRANTED : AccessStatus.DENIED,
        enteredPin: pin,
        ipAddress,
        detail: validBooking
          ? `User: ${validBooking.userName} (${validBooking.bookingCode})`
          : 'Invalid or expired PIN',
      },
    });

    if (!validBooking) {
      return NextResponse.json(
        { granted: false, error: 'Invalid or expired PIN' },
        { status: 403 }
      );
    }

    // อัปเดตสถานะการจองเป็น ACTIVE และบันทึกเวลาเช็กอินครั้งแรก
    if (validBooking.status === BookingStatus.CONFIRMED || !validBooking.checkedInAt) {
      await prisma.booking.update({
        where: { id: validBooking.id },
        data: {
          status: BookingStatus.ACTIVE,
          checkedInAt: validBooking.checkedInAt ?? now,
        },
      });
    }

    return NextResponse.json({
      granted: true,
      userName: validBooking.userName,
      bookingCode: validBooking.bookingCode,
      unlockDuration: room.unlockDurationMs,
    });
  } catch {
    return NextResponse.json(
      { granted: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
