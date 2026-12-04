# Co-Work Smart Lock System

ระบบจองห้องประชุมและควบคุมกลอนประตูอัจฉริยะ (Smart Coworking Space Booking & Hybrid Access Control System) พัฒนาด้วย **Next.js (App Router)**, **PostgreSQL + Prisma**, **MQTT (HiveMQ)** และ **ESP32** รองรับทั้งการกดรหัส **PIN 6 หลักผ่าน 4x4 Keypad หน้าห้อง** และการ**สั่งปลดล็อคผ่านหน้าเว็บแบบเรียลไทม์**

---

## Key Features

### 1. ระบบจองห้องประชุม (Room Reservation)
* ตรวจสอบช่วงเวลาว่างของแต่ละห้องแบบอัตโนมัติ ป้องกันการจองซ้อนทับ (Time-slot overlap validation)
* สร้างรหัสผ่าน **PIN 6 หลัก** อัตโนมัติสำหรับแต่ละรายการจอง พร้อมรหัสอ้างอิง (`BK-YYYYMMDD-XXXX`)
* อนุโลมเวลาเข้าใช้งานก่อนเริ่มรอบจองได้ **10 นาที (Grace Period)** และอัปเดตสถานะเป็น `ACTIVE` อัตโนมัติเมื่อมีการปลดล็อคครั้งแรก

### 2. ระบบควบคุมประตูแบบไฮบริด (Hybrid Door Access Control)
* **Keypad PIN Verification (`POST /api/access/verify-pin`):** บอร์ด ESP32 ส่งรหัส PIN 6 หลักพร้อม `deviceKey` ของห้องเข้ามาตรวจสอบสิทธิ์กับเซิร์ฟเวอร์ก่อนสั่งจ่ายไฟเปิดกลอน
* **Web Remote Unlock (`POST /api/access/remote-unlock`):** ผู้จองสามารถกดปุ่มปลดล็อคประตูผ่านหน้าเว็บในช่วงเวลาที่จองไว้ โดยระบบจะส่งคำสั่งผ่าน **MQTT Broker** ไปยังบอร์ดของห้องนั้นทันที
* **Admin Override:** ผู้ดูแลระบบสามารถสั่งปลดล็อคฉุกเฉินได้ทุกห้องจากหน้าแดชบอร์ด

### 3. ระบบยืนยันตัวตนและความปลอดภัย (Authentication & Audit Logs)
* ระบบ Login แยกสิทธิ์ **`USER`** และ **`ADMIN`** ด้วย Custom HMAC-SHA256 **JWT (HTTP-Only Cookie)** และการเข้ารหัสรหัสผ่านด้วย **`scrypt`**
* ปกปิดข้อมูลสำคัญ (`deviceKey`, `mqttTopic`, `pinCode` ของผู้อื่น) จากผู้ใช้งานทั่วไป
* บันทึกประวัติการเข้า-ออกและคำสั่งปลดล็อคทั้งหมดลงตาราง **`AccessLog`** (`KEYPAD_PIN`, `WEB_REMOTE`, `ADMIN_OVERRIDE`, `EMERGENCY_BUTTON`) พร้อมสถานะ `GRANTED` / `DENIED`

### 4. แดชบอร์ดผู้ดูแลระบบ (`/admin`)
* สร้าง/แก้ไขข้อมูลห้องประชุม กำหนดความจุ สิ่งอำนวยความสะดวก สถานะห้อง (`AVAILABLE`, `MAINTENANCE`, `INACTIVE`) และระยะเวลาจ่ายไฟเปิดกลอน (`unlockDurationMs`)
* จัดการและสุ่ม **`deviceKey`** ใหม่สำหรับบอร์ด ESP32 รวมถึงติดตามสถานะออนไลน์ (`isOnline` / `lastHeartbeat`)

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend & API** | Next.js 16.5 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| **Database & ORM** | PostgreSQL 16, Prisma ORM v6 |
| **Authentication** | Custom JWT (HMAC-SHA256) + HTTP-Only Cookies, Node `crypto` (`scrypt`) |
| **IoT Messaging** | MQTT (`mqtt` v5) + HiveMQ Community Edition Broker |
| **Hardware (Target)** | ESP32, 4x4 Matrix Keypad, 0.96" OLED (I2C), Relay Module, LM2596, 12V Solenoid Lock |

---

## Project Structure

```text
cowork-smart-lock/
├── prisma/
│   ├── schema.prisma               # Database models (User, Room, Booking, AccessLog)
│   └── seed.ts                     # ข้อมูลเริ่มต้น (Admin/User, ห้องประชุม 3 ห้อง, PIN ทดสอบ)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── access/
│   │   │   │   ├── logs/           # ดึงประวัติการเข้า-ออก (Admin)
│   │   │   │   ├── remote-unlock/  # สั่งปลดล็อคผ่าน MQTT (User / Admin Override)
│   │   │   │   └── verify-pin/     # ตรวจสอบ PIN 6 หลักจาก ESP32 Keypad
│   │   │   ├── auth/               # login, logout, me
│   │   │   ├── bookings/           # จัดการรายการจองและเช็กช่วงเวลาว่าง
│   │   │   └── rooms/              # จัดการห้องประชุมและ Device Key
│   │   ├── admin/                  # หน้าแดชบอร์ดจัดการห้อง อุปกรณ์ IoT และ Audit Logs
│   │   ├── login/                  # หน้าเข้าสู่ระบบ
│   │   └── page.tsx                # หน้าหลักสำหรับจองห้องและกดปลดล็อคผ่านเว็บ
│   └── lib/
│       ├── auth.ts                 # ฟังก์ชันสร้าง/ตรวจสอบ JWT และ Hash รหัสผ่าน
│       ├── mqtt.ts                 # ตัวเชื่อมต่อ MQTT Broker สำหรับส่งคำสั่ง UNLOCK
│       └── prisma.ts               # Prisma Client singleton
├── package.json
└── README.md
```

---

## Getting Started

### 1. ติดตั้ง Dependencies
```bash
npm install
```

### 2. เปิดใช้งาน PostgreSQL และ HiveMQ MQTT Broker (Docker)
รันคอนเทนเนอร์ฐานข้อมูลและ MQTT Broker ในเครื่อง:

```bash
# 1. PostgreSQL Database
docker run -d --name cowork-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=cowork_db -p 5432:5432 postgres:16

# 2. HiveMQ MQTT Broker (Port 1883: MQTT, Port 8080: Web Control Center)
docker run -d --name hivemq-broker -p 1883:1883 -p 8080:8080 hivemq/hivemq-ce:latest
```

### 3. ตั้งค่า Environment Variables (`.env`)
สร้างไฟล์ `.env` ที่ Root ของโปรเจกต์:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/cowork_db?schema=public"
JWT_SECRET="change-this-to-a-secure-random-secret"

# Local Docker HiveMQ Broker
MQTT_BROKER_URL="mqtt://localhost:1883"
MQTT_USERNAME=""
MQTT_PASSWORD=""
```

### 4. สร้างตารางฐานข้อมูลและ Seed ข้อมูลทดสอบ
```bash
npx prisma db push
npx prisma db seed
```

### 5. รันเซิร์ฟเวอร์พัฒนา (Development Server)
```bash
npm run dev
```
เปิดเบราว์เซอร์ไปที่ [http://localhost:3000](http://localhost:3000) (และ HiveMQ Web UI ที่ [http://localhost:8080](http://localhost:8080) User: `admin` / Pass: `hivemq`)

---

## Default Test Accounts & Demo Data

หลังจากรัน `npx prisma db seed` ระบบจะสร้างข้อมูลสำหรับทดสอบดังนี้:

| Role | Email | Password | รายละเอียด |
| :--- | :--- | :--- | :--- |
| **ADMIN** | `admin@cowork.local` | `admin1234` | จัดการห้องประชุม, สุ่ม `deviceKey`, กด Admin Override, ดู Access Logs |
| **USER** | `sunny@cowork.local` | `user1234` | จองห้องประชุม, ดู PIN 6 หลัก, สั่งปลดล็อคห้องที่จองผ่านหน้าเว็บ |

* **ห้องทดสอบเริ่มต้น:** `RM-A01` (Meeting Room A) — MQTT Topic: `cowork/room-a/cmd`
* **รายการจองทดสอบ (`BK-DEMO-0001`):** ใช้งานได้ทันทีหลัง Seed ด้วยรหัส **PIN: `123456`**

---

## API Endpoints Overview

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Public | เข้าสู่ระบบและตั้งค่า HTTP-Only JWT Cookie |
| `POST` | `/api/auth/logout` | Auth | ออกจากระบบและล้าง Cookie |
| `GET` | `/api/auth/me` | Auth | ดึงข้อมูลผู้ใช้งานปัจจุบัน |
| `GET` / `POST` | `/api/rooms` | Auth / Admin | ดูรายการห้องประชุม / สร้างห้องใหม่ (Admin) |
| `PATCH` / `DELETE` | `/api/rooms/[id]` | Admin | อัปเดตข้อมูลห้อง รีเซ็ต `deviceKey` หรือลบห้อง |
| `GET` / `POST` | `/api/bookings` | Auth | ดูรายการจองของตนเองและตารางว่าง / สร้างการจองใหม่ |
| `PATCH` / `DELETE` | `/api/bookings/[id]` | Auth | ยกเลิกการจอง |
| `POST` | `/api/access/verify-pin` | ESP32 Device | ตรวจสอบรหัส PIN 6 หลัก + `deviceKey` จาก Keypad หน้าห้อง |
| `POST` | `/api/access/remote-unlock` | Auth / Admin | ส่งคำสั่ง JSON `{"action":"UNLOCK","duration":5000}` ผ่าน MQTT |
| `GET` | `/api/access/logs` | Admin | ดึงประวัติการเข้า-ออกทั้งหมด |

---

## Roadmap

* [x] ออกแบบ Database Schema ด้วย Prisma (`User`, `Room`, `Booking`, `AccessLog`) และ Seed ข้อมูลทดสอบ
* [x] พัฒนาระบบ Authentication (Custom JWT HTTP-Only Cookie + `scrypt`)
* [x] พัฒนา API Routes และหน้า UI สำหรับการจองห้อง (`/`) และจัดการระบบ (`/admin`)
* [x] เชื่อมต่อ HiveMQ MQTT Broker และทดสอบสั่งปลดล็อคจากหน้าเว็บสำเร็จ
* [ ] พัฒนาเฟิร์มแวร์ ESP32 (`firmware/`) สำหรับรับค่า 4x4 Keypad, แสดงผลจอ OLED I2C, รับคำสั่ง MQTT และควบคุม Relay 12V Solenoid Lock
* [ ] รวมคอนเทนเนอร์ PostgreSQL และ HiveMQ ไว้ใน `docker-compose.yml`
