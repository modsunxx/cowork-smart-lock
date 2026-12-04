import { PrismaClient, Role, RoomStatus, BookingStatus } from '@prisma/client';
import { randomBytes, scryptSync } from 'node:crypto';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

async function main() {
  console.log('🌱 เริ่มต้น Seed ข้อมูลระบบ Co-Work Smart Lock...');

  // 1. สร้างบัญชีผู้ใช้งานเริ่มต้น (Admin & User)
  const admin = await prisma.user.upsert({
    where: { email: 'admin@cowork.local' },
    update: {},
    create: {
      email: 'admin@cowork.local',
      passwordHash: hashPassword('admin1234'),
      fullName: 'System Admin',
      phone: '081-000-0001',
      department: 'IT & Facilities',
      role: Role.ADMIN,
      isActive: true,
    },
  });

  const user = await prisma.user.upsert({
    where: { email: 'sunny@cowork.local' },
    update: {},
    create: {
      email: 'sunny@cowork.local',
      passwordHash: hashPassword('user1234'),
      fullName: 'Sunny',
      phone: '089-000-0002',
      department: 'ICT / Student Council',
      role: Role.USER,
      isActive: true,
    },
  });

  console.log(`✅ สร้างบัญชีผู้ใช้สำเร็จ: ${admin.email} (ADMIN), ${user.email} (USER)`);

  // 2. สร้างข้อมูลห้องประชุมเริ่มต้น
  const roomA = await prisma.room.upsert({
    where: { code: 'RM-A01' },
    update: {},
    create: {
      code: 'RM-A01',
      name: 'Meeting Room A',
      floor: 'ชั้น 1 โซน Co-Working',
      description: 'ห้องประชุมหลักติดตั้งชุดควบคุม ESP32 + 4x4 Keypad + 12V Solenoid Lock',
      capacity: 6,
      amenities: ['Smart TV 55"', 'Whiteboard', 'Wi-Fi 6', 'HDMI'],
      status: RoomStatus.AVAILABLE,
      mqttTopic: 'cowork/room-a/cmd',
      deviceKey: 'secret-key-room-a-1234',
      unlockDurationMs: 5000,
    },
  });

  const roomB = await prisma.room.upsert({
    where: { code: 'RM-B02' },
    update: {},
    create: {
      code: 'RM-B02',
      name: 'Focus Pod B',
      floor: 'ชั้น 1 โซน Quiet',
      description: 'ห้องประชุมขนาดเล็กสำหรับทำงานกลุ่มย่อยและประชุมออนไลน์',
      capacity: 4,
      amenities: ['Monitor 27"', 'Wi-Fi 6', 'Power Strip'],
      status: RoomStatus.AVAILABLE,
      mqttTopic: 'cowork/room-b/cmd',
      deviceKey: 'secret-key-room-b-5678',
      unlockDurationMs: 5000,
    },
  });

  const roomC = await prisma.room.upsert({
    where: { code: 'RM-C03' },
    update: {},
    create: {
      code: 'RM-C03',
      name: 'Workshop Room C',
      floor: 'ชั้น 2 โซน Maker',
      description: 'ห้องเวิร์กชอปขนาดใหญ่สำหรับจัดกิจกรรมและระดมสมอง',
      capacity: 12,
      amenities: ['Projector', 'Whiteboard', 'Sound System', 'Wi-Fi 6'],
      status: RoomStatus.MAINTENANCE,
      mqttTopic: 'cowork/room-c/cmd',
      deviceKey: 'secret-key-room-c-9012',
      unlockDurationMs: 5000,
    },
  });

  console.log(`✅ สร้างห้องประชุมสำเร็จ: ${roomA.code}, ${roomB.code}, ${roomC.code}`);

  // 3. สร้างรายการจองตัวอย่างที่ใช้งานได้ทันที (สำหรับทดสอบ PIN 123456 บน Keypad/API)
  const now = new Date();
  const startTime = new Date(now.getTime() - 15 * 60 * 1000); // เริ่มไปแล้ว 15 นาที
  const endTime = new Date(now.getTime() + 2 * 60 * 60 * 1000); // ใช้งานได้อีก 2 ชั่วโมง

  const demoBooking = await prisma.booking.upsert({
    where: { bookingCode: 'BK-DEMO-0001' },
    update: {
      startTime,
      endTime,
      status: BookingStatus.CONFIRMED,
    },
    create: {
      bookingCode: 'BK-DEMO-0001',
      userId: user.id,
      userName: user.fullName,
      purpose: 'ทดสอบระบบ Smart Lock Prototype',
      attendees: 3,
      roomId: roomA.id,
      pinCode: '123456',
      startTime,
      endTime,
      status: BookingStatus.CONFIRMED,
    },
  });

  console.log(
    `✅ สร้างรายการจองทดสอบสำเร็จ: ห้อง ${roomA.name} | PIN: ${demoBooking.pinCode}`
  );
  console.log('🎉 Seed ข้อมูลทั้งหมดเรียบร้อยแล้ว!');
}

main()
  .catch((e) => {
    console.error('❌ เกิดข้อผิดพลาดในการ Seed ข้อมูล:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
