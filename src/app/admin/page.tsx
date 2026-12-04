'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
}

interface AdminRoom {
  id: string;
  code: string;
  name: string;
  floor: string | null;
  description: string | null;
  capacity: number;
  amenities: string[];
  status: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';
  mqttTopic: string;
  deviceKey: string;
  isOnline: boolean;
  lastHeartbeat: string | null;
  unlockDurationMs: number;
}

interface AdminBooking {
  id: string;
  bookingCode: string;
  userName: string;
  purpose: string | null;
  attendees: number;
  pinCode: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  room: { id: string; code: string; name: string };
  user?: { email: string; department: string | null } | null;
}

interface AdminAccessLog {
  id: string;
  method: string;
  status: 'GRANTED' | 'DENIED';
  enteredPin: string | null;
  detail: string | null;
  ipAddress: string | null;
  timestamp: string;
  room: { code: string; name: string };
}

export default function AdminPage() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [logs, setLogs] = useState<AdminAccessLog[]>([]);

  // ฟอร์มเพิ่มห้องประชุมใหม่
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [floor, setFloor] = useState('');
  const [capacity, setCapacity] = useState(4);
  const [amenities, setAmenities] = useState('');
  const [mqttTopic, setMqttTopic] = useState('');
  const [unlockDurationMs, setUnlockDurationMs] = useState(5000);

  const [creatingRoom, setCreatingRoom] = useState(false);
  const [unlockingRoomId, setUnlockingRoomId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchAllAdminData = useCallback(async () => {
    try {
      const [roomsRes, bookingsRes, logsRes] = await Promise.all([
        fetch('/api/rooms'),
        fetch('/api/bookings'),
        fetch('/api/access/logs'),
      ]);

      const [roomsData, bookingsData, logsData] = await Promise.all([
        roomsRes.json(),
        bookingsRes.json(),
        logsRes.json(),
      ]);

      if (Array.isArray(roomsData)) setRooms(roomsData);
      if (bookingsData && Array.isArray(bookingsData.bookings)) {
        setBookings(bookingsData.bookings);
      }
      if (Array.isArray(logsData)) setLogs(logsData);
    } catch (err) {
      console.error('Admin fetch error:', err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) {
          router.push('/login');
          return;
        }
        const data = await res.json();
        if (data.user?.role !== 'ADMIN') {
          router.push('/');
          return;
        }
        if (active) {
          setUser(data.user);
          setAuthChecking(false);
          fetchAllAdminData();
        }
      } catch {
        router.push('/login');
      }
    })();

    const interval = setInterval(() => {
      if (!authChecking) fetchAllAdminData();
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [router, fetchAllAdminData, authChecking]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRoom(true);
    setMessage(null);

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          name,
          floor,
          capacity,
          amenities,
          mqttTopic,
          unlockDurationMs,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'สร้างห้องไม่สำเร็จ' });
      } else {
        setMessage({
          type: 'success',
          text: `เพิ่มห้อง [${data.code}] ${data.name} เรียบร้อยแล้ว`,
        });
        setCode('');
        setName('');
        setFloor('');
        setAmenities('');
        setMqttTopic('');
        fetchAllAdminData();
      }
    } catch {
      setMessage({ type: 'error', text: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' });
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleUpdateRoom = async (
    roomId: string,
    payload: Record<string, unknown>,
    successText: string
  ) => {
    setMessage(null);
    try {
      const res = await fetch(`/api/rooms/${roomId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json();
        setMessage({ type: 'error', text: data.error || 'อัปเดตห้องไม่สำเร็จ' });
      } else {
        setMessage({ type: 'success', text: successText });
        fetchAllAdminData();
      }
    } catch {
      setMessage({ type: 'error', text: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' });
    }
  };

  const handleDeleteRoom = async (room: AdminRoom) => {
    if (!confirm(`ยืนยันการลบห้อง [${room.code}] ${room.name} และข้อมูลการจองทั้งหมดของห้องนี้?`)) {
      return;
    }
    setMessage(null);
    try {
      const res = await fetch(`/api/rooms/${room.id}`, { method: 'DELETE' });
      if (res.ok) {
        setMessage({ type: 'success', text: `ลบห้อง [${room.code}] เรียบร้อยแล้ว` });
        fetchAllAdminData();
      }
    } catch {
      setMessage({ type: 'error', text: 'ลบห้องไม่สำเร็จ' });
    }
  };

  const handleAdminOverride = async (room: AdminRoom) => {
    setUnlockingRoomId(room.id);
    setMessage(null);
    try {
      const res = await fetch('/api/access/remote-unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.id, isAdmin: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'สั่งปลดล็อคไม่สำเร็จ' });
      } else {
        setMessage({ type: 'success', text: `Admin Override: ${data.message}` });
        fetchAllAdminData();
      }
    } catch {
      setMessage({ type: 'error', text: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' });
    } finally {
      setUnlockingRoomId(null);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setMessage({ type: 'success', text: 'ยกเลิกรายการจองเรียบร้อยแล้ว' });
        fetchAllAdminData();
      }
    } catch {
      setMessage({ type: 'error', text: 'ยกเลิกรายการจองไม่สำเร็จ' });
    }
  };

  if (authChecking || !user) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center">
        กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 pb-6 gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold mb-1">
              ADMIN CONTROL PANEL
            </div>
            <h1 className="text-3xl font-bold text-white tracking-tight">
              ศูนย์ควบคุมระบบ Smart Lock & ห้องประชุม
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              จัดการห้องประชุม, ตั้งค่าบอร์ด ESP32, สั่งเปิดประตูฉุกเฉิน และตรวจสอบ Security Logs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm px-4 py-2 rounded-xl transition"
            >
              ไปหน้าจองห้อง (User View)
            </Link>
            <button
              onClick={handleLogout}
              className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-sm font-medium px-4 py-2 rounded-xl transition cursor-pointer"
            >
              ออกจากระบบ
            </button>
          </div>
        </header>

        {/* Alert Banner */}
        {message && (
          <div
            className={`p-4 rounded-xl border ${
              message.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                : 'bg-rose-950/60 border-rose-500/50 text-rose-300'
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Section 1: จัดการห้องประชุม + บอร์ด ESP32 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* ฟอร์มเพิ่มห้องประชุมใหม่ */}
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 h-fit">
            <h2 className="text-xl font-semibold text-white">เพิ่มห้องประชุมใหม่</h2>
            <form onSubmit={handleCreateRoom} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">รหัสห้อง (OLED) *</label>
                  <input
                    type="text"
                    required
                    placeholder="RM-D04"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white uppercase focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">ความจุ (คน) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">ชื่อห้องประชุม *</label>
                <input
                  type="text"
                  required
                  placeholder="เช่น IoT Lab Room D"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">ชั้น / โซน</label>
                <input
                  type="text"
                  placeholder="เช่น ชั้น 2 โซนวิศวกรรม"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  สิ่งอำนวยความสะดวก (คั่นด้วยลูกน้ำ)
                </label>
                <input
                  type="text"
                  placeholder="Smart TV, Whiteboard, Wi-Fi 6"
                  value={amenities}
                  onChange={(e) => setAmenities(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    MQTT Topic (เว้นว่าง=อัตโนมัติ)
                  </label>
                  <input
                    type="text"
                    placeholder="cowork/room-d/cmd"
                    value={mqttTopic}
                    onChange={(e) => setMqttTopic(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    เวลาเปิดกลอน (ms)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={unlockDurationMs}
                    onChange={(e) => setUnlockDurationMs(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingRoom}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2.5 rounded-lg text-sm transition cursor-pointer disabled:opacity-50"
              >
                {creatingRoom ? 'กำลังบันทึก...' : '+ เพิ่มห้องและสร้าง Device Key'}
              </button>
            </form>
          </section>

          {/* รายการห้องประชุม & ควบคุมฮาร์ดแวร์ ESP32 */}
          <section className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-semibold text-white">
              ห้องประชุมและอุปกรณ์ ESP32 ({rooms.length} ห้อง)
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono bg-cyan-500/15 text-cyan-300 px-2 py-0.5 rounded">
                          {room.code}
                        </span>
                        <h3 className="text-lg font-semibold text-white mt-1">{room.name}</h3>
                        <p className="text-xs text-slate-400">
                          {room.floor || '-'} • จุได้ {room.capacity} คน • เปิดกลอน{' '}
                          {room.unlockDurationMs / 1000} วิ
                        </p>
                      </div>

                      <select
                        value={room.status}
                        onChange={(e) =>
                          handleUpdateRoom(
                            room.id,
                            { status: e.target.value },
                            `เปลี่ยนสถานะห้อง ${room.code} เป็น ${e.target.value}`
                          )
                        }
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg border cursor-pointer focus:outline-none ${
                          room.status === 'AVAILABLE'
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                            : room.status === 'MAINTENANCE'
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        <option value="AVAILABLE" className="bg-slate-900 text-emerald-300">
                          AVAILABLE
                        </option>
                        <option value="MAINTENANCE" className="bg-slate-900 text-amber-300">
                          MAINTENANCE
                        </option>
                        <option value="INACTIVE" className="bg-slate-900 text-rose-300">
                          INACTIVE
                        </option>
                      </select>
                    </div>

                    {/* ข้อมูลการเชื่อมต่อ ESP32 */}
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5 text-xs font-mono">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">ESP32 Status:</span>
                        <span
                          className={
                            room.isOnline ? 'text-emerald-400' : 'text-slate-500'
                          }
                        >
                          {room.isOnline ? '● Connected' : '○ Waiting for ESP32'}
                        </span>
                      </div>
                      <div className="text-slate-300 truncate">
                        <span className="text-slate-500">Topic: </span>
                        {room.mqttTopic}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-slate-300">
                        <span className="truncate">
                          <span className="text-slate-500">Key: </span>
                          {room.deviceKey}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRoom(
                              room.id,
                              { regenerateKey: true },
                              `สร้าง Device Key ใหม่ให้ห้อง ${room.code} แล้ว`
                            )
                          }
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 shrink-0 underline cursor-pointer"
                        >
                          สุ่ม Key ใหม่
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => handleAdminOverride(room)}
                      disabled={unlockingRoomId === room.id}
                      className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2 rounded-lg text-xs transition cursor-pointer disabled:opacity-50"
                    >
                      {unlockingRoomId === room.id
                        ? 'กำลังสั่งเปิด...'
                        : 'Admin Override (เปิดประตู)'}
                    </button>
                    <button
                      onClick={() => handleDeleteRoom(room)}
                      className="bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 px-3 py-2 rounded-lg text-xs transition cursor-pointer"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Section 2: รายการจองทั้งหมดในระบบ */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-xl font-semibold text-white">
            รายการจองทั้งหมดในระบบ ({bookings.length} รายการ)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-xs">
                  <th className="pb-2">รหัสจอง</th>
                  <th className="pb-2">ห้อง</th>
                  <th className="pb-2">ผู้จอง</th>
                  <th className="pb-2">ช่วงเวลา</th>
                  <th className="pb-2">PIN</th>
                  <th className="pb-2">สถานะ</th>
                  <th className="pb-2 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 font-mono text-slate-300">{b.bookingCode}</td>
                    <td className="py-3 text-cyan-400 font-medium">
                      [{b.room.code}] {b.room.name}
                    </td>
                    <td className="py-3 text-slate-200">
                      {b.userName}
                      {b.user?.email && (
                        <span className="block text-slate-500">{b.user.email}</span>
                      )}
                    </td>
                    <td className="py-3 text-slate-300">
                      {new Date(b.startTime).toLocaleString('th-TH', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}{' '}
                      -{' '}
                      {new Date(b.endTime).toLocaleTimeString('th-TH', {
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 font-mono font-bold text-white">{b.pinCode}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          b.status === 'ACTIVE'
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : b.status === 'CONFIRMED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {(b.status === 'CONFIRMED' || b.status === 'ACTIVE') && (
                        <button
                          onClick={() => handleCancelBooking(b.id)}
                          className="text-rose-400 hover:text-rose-300 underline cursor-pointer"
                        >
                          ยกเลิกสิทธิ์
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {bookings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-500">
                      ยังไม่มีรายการจองในระบบ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Security & Audit Access Logs */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">
              Security & Audit Access Logs (บันทึกการเข้า-ออกทั้งหมด)
            </h2>
            <span className="text-xs text-slate-400">อัปเดตอัตโนมัติทุก 5 วิ</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-xs">
                  <th className="pb-2">เวลา</th>
                  <th className="pb-2">ห้อง</th>
                  <th className="pb-2">วิธีเข้า</th>
                  <th className="pb-2">PIN ที่กด</th>
                  <th className="pb-2">รายละเอียด</th>
                  <th className="pb-2">IP / อุปกรณ์</th>
                  <th className="pb-2">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 text-slate-400">
                      {new Date(log.timestamp).toLocaleString('th-TH', {
                        dateStyle: 'short',
                        timeStyle: 'medium',
                      })}
                    </td>
                    <td className="py-2.5 text-slate-200">
                      [{log.room.code}] {log.room.name}
                    </td>
                    <td className="py-2.5 font-mono text-cyan-400">{log.method}</td>
                    <td className="py-2.5 font-mono text-amber-300">
                      {log.enteredPin || '-'}
                    </td>
                    <td className="py-2.5 text-slate-300">{log.detail || '-'}</td>
                    <td className="py-2.5 font-mono text-slate-400">
                      {log.ipAddress || '-'}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          log.status === 'GRANTED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-4 text-center text-slate-500">
                      ยังไม่มีประวัติการเข้า-ออกในระบบ
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
