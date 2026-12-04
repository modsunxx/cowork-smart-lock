import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendUnlockCommand } from '@/lib/mqtt';
import { getCurrentUser } from '@/lib/auth';
import {
  AccessMethod,
  AccessStatus,
  BookingStatus,
  Role,
} from '@prisma/client';

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: 'กรุณาเข้าสู่ระบบก่อนสั่งปลดล็อคประตู' },
        { status: 401 }
      );
    }

    const { roomId, bookingId, isAdmin } = await req.json();

    if (!roomId) {
      return NextResponse.json({ error: 'กรุณาระบุห้อง' }, { status: 400 });
    }

    const ipAddress =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      'Web-Client';

    const room = await prisma.room.findUnique({ where: { id: roomId } });
    if (!room) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลห้อง' }, { status: 404 });
    }

    const now = new Date();
    let activeBookingId: string | null = null;
    let logDetail = '';

    if (isAdmin) {
      // ตรวจสอบสิทธิ์ ADMIN จริงจาก JWT ใน Cookie
      if (user.role !== Role.ADMIN) {
        await prisma.accessLog.create({
          data: {
            roomId: room.id,
            userId: user.id,
            method: AccessMethod.ADMIN_OVERRIDE,
            status: AccessStatus.DENIED,
            ipAddress,
            detail: `Unauthorized admin override attempt by ${user.email}`,
          },
        });

        return NextResponse.json(
          { error: 'ไม่มีสิทธิ์ใช้งานคำสั่ง Admin Override' },
          { status: 403 }
        );
      }

      logDetail = `Admin Override by ${user.fullName}`;
    } else {
      if (!bookingId) {
        return NextResponse.json({ error: 'ไม่พบรหัสการจอง' }, { status: 400 });
      }

      const graceTime = new Date(now.getTime() + 10 * 60 * 1000);

      const booking = await prisma.booking.findFirst({
        where: {
          id: bookingId,
          roomId: room.id,
          ...(user.role === Role.ADMIN ? {} : { userId: user.id }),
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
          startTime: { lte: graceTime },
          endTime: { gte: now },
        },
      });

      if (!booking) {
        return NextResponse.json(
          { error: 'ไม่อยู่ในช่วงเวลาที่จองไว้ (เข้าได้ก่อนเวลา 10 นาที)' },
          { status: 403 }
        );
      }

      activeBookingId = booking.id;
      logDetail = `User: ${booking.userName} (${booking.bookingCode})`;

      if (booking.status === BookingStatus.CONFIRMED || !booking.checkedInAt) {
        await prisma.booking.update({
          where: { id: booking.id },
          data: {
            status: BookingStatus.ACTIVE,
            checkedInAt: booking.checkedInAt ?? now,
          },
        });
      }
    }

    // ส่งคำสั่งผ่าน MQTT ไปปลดล็อค ESP32 ตามระยะเวลาที่ตั้งไว้ของห้องนั้น
    await sendUnlockCommand(room.mqttTopic, room.unlockDurationMs);

    await prisma.accessLog.create({
      data: {
        roomId: room.id,
        bookingId: activeBookingId,
        userId: user.id,
        method: isAdmin ? AccessMethod.ADMIN_OVERRIDE : AccessMethod.WEB_REMOTE,
        status: AccessStatus.GRANTED,
        ipAddress,
        detail: logDetail,
      },
    });

    return NextResponse.json({
      success: true,
      message: `ปลดล็อคประตู ${room.name} สำเร็จ (${room.unlockDurationMs / 1000} วินาที)`,
    });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'MQTT Publish failed';
    return NextResponse.json(
      { error: `ส่งคำสั่งปลดล็อคไม่สำเร็จ: ${errMsg}` },
      { status: 500 }
    );
  }
}
