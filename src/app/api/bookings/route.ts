import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BookingStatus, Role, RoomStatus } from '@prisma/client';

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' },
        { status: 401 }
      );
    }

    const isAdmin = user.role === Role.ADMIN;

    // 1. ดึงรายการจอง (Admin เห็นทั้งหมด, User เห็นเฉพาะของตัวเองเพื่อป้องกัน PIN รั่วไหล)
    const bookings = await prisma.booking.findMany({
      where: isAdmin ? {} : { userId: user.id },
      include: {
        room: true,
        user: {
          select: { id: true, fullName: true, email: true, department: true },
        },
      },
      orderBy: { startTime: 'desc' },
    });

    // 2. ดึงช่วงเวลาที่ไม่ว่างของทุกห้อง (ไม่ส่ง pinCode ออกไป) เพื่อให้ผู้ใช้เช็กตารางว่างก่อนจอง
    const busySlots = await prisma.booking.findMany({
      where: {
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE, BookingStatus.PENDING] },
        endTime: { gte: new Date() },
      },
      select: {
        id: true,
        roomId: true,
        startTime: true,
        endTime: true,
        status: true,
        room: { select: { code: true, name: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    return NextResponse.json({ bookings, busySlots });
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถดึงข้อมูลการจองได้' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: 'กรุณาเข้าสู่ระบบก่อนทำการจองห้อง' },
        { status: 401 }
      );
    }

    const { roomId, startTime, endTime, purpose, attendees } = await req.json();

    if (!roomId || !startTime || !endTime) {
      return NextResponse.json(
        { error: 'กรุณาระบุห้อง เวลาเริ่ม และเวลาสิ้นสุดให้ครบถ้วน' },
        { status: 400 }
      );
    }

    const start = new Date(startTime);
    const end = new Date(endTime);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      return NextResponse.json(
        { error: 'เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น' },
        { status: 400 }
      );
    }

    const room = await prisma.room.findUnique({ where: { id: roomId } });
    if (!room) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลห้องประชุม' }, { status: 404 });
    }

    if (room.status !== RoomStatus.AVAILABLE) {
      return NextResponse.json(
        { error: `ห้อง ${room.name} ไม่พร้อมให้บริการในขณะนี้ (${room.status})` },
        { status: 400 }
      );
    }

    const numAttendees = Number(attendees) || 1;
    if (numAttendees < 1 || numAttendees > room.capacity) {
      return NextResponse.json(
        { error: `จำนวนผู้เข้าร่วมต้องอยู่ระหว่าง 1 - ${room.capacity} คน` },
        { status: 400 }
      );
    }

    // เช็กว่าห้องว่างในช่วงเวลาที่เลือกไหม
    const overlap = await prisma.booking.findFirst({
      where: {
        roomId,
        status: {
          in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE, BookingStatus.PENDING],
        },
        AND: [{ startTime: { lt: end } }, { endTime: { gt: start } }],
      },
    });

    if (overlap) {
      return NextResponse.json(
        { error: 'ห้องถูกจองในช่วงเวลานี้แล้ว กรุณาเลือกช่วงเวลาอื่น' },
        { status: 409 }
      );
    }

    // สุ่ม PIN 6 หลัก (100000 - 999999) ที่ไม่ซ้ำกับรายการที่ยังใช้งานอยู่
    let pinCode = '';
    let isDuplicate = true;
    while (isDuplicate) {
      pinCode = Math.floor(100000 + Math.random() * 900000).toString();
      const existingPin = await prisma.booking.findFirst({
        where: {
          roomId,
          pinCode,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
          endTime: { gte: new Date() },
        },
      });
      if (!existingPin) isDuplicate = false;
    }

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const bookingCode = `BK-${datePart}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const booking = await prisma.booking.create({
      data: {
        bookingCode,
        userId: user.id,
        userName: user.fullName,
        purpose: purpose?.trim() || null,
        attendees: numAttendees,
        roomId,
        pinCode,
        startTime: start,
        endTime: end,
        status: BookingStatus.CONFIRMED,
      },
      include: { room: true },
    });

    return NextResponse.json(booking, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'ไม่สามารถสร้างการจองได้' },
      { status: 500 }
    );
  }
}
