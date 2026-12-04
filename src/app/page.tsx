'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  department: string | null;
  role: 'USER' | 'ADMIN';
}

interface Room {
  id: string;
  code: string;
  name: string;
  floor: string | null;
  description: string | null;
  capacity: number;
  amenities: string[];
  status: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE';
}

interface Booking {
  id: string;
  bookingCode: string;
  userName: string;
  purpose: string | null;
  attendees: number;
  pinCode: string;
  startTime: string;
  endTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  room: Room;
}

interface BusySlot {
  id: string;
  roomId: string;
  startTime: string;
  endTime: string;
  status: string;
  room: { code: string; name: string };
}

interface AccessLog {
  id: string;
  method: string;
  status: 'GRANTED' | 'DENIED';
  detail: string | null;
  timestamp: string;
  room: Room;
}

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [logs, setLogs] = useState<AccessLog[]>([]);

  const [roomId, setRoomId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [attendees, setAttendees] = useState(2);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  const [loading, setLoading] = useState(false);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [roomsRes, bookingsRes, logsRes] = await Promise.all([
        fetch('/api/rooms'),
        fetch('/api/bookings'),
        fetch('/api/access/logs'),
      ]);

      if (bookingsRes.status === 401 || logsRes.status === 401) {
        router.push('/login');
        return;
      }

      const [roomsData, bookingsData, logsData] = await Promise.all([
        roomsRes.json(),
        bookingsRes.json(),
        logsRes.json(),
      ]);

      if (Array.isArray(roomsData)) {
        setRooms(roomsData);
        setRoomId((prev) => {
          if (prev) return prev;
          const firstAvailable = roomsData.find((r: Room) => r.status === 'AVAILABLE');
          return firstAvailable ? firstAvailable.id : roomsData[0]?.id || '';
        });
      }
      if (bookingsData && Array.isArray(bookingsData.bookings)) {
        setBookings(bookingsData.bookings);
        setBusySlots(bookingsData.busySlots || []);
      }
      if (Array.isArray(logsData)) {
        setLogs(logsData);
      }
    } catch (err) {
      console.error('Failed to fetch data:', err);
    }
  }, [router]);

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
        if (active) {
          setUser(data.user);
          setAuthChecking(false);
          fetchData();
        }
      } catch {
        router.push('/login');
      }
    })();

    const interval = setInterval(() => {
      if (!authChecking) fetchData();
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [router, fetchData, authChecking]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, startTime, endTime, purpose, attendees }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'เกิดข้อผิดพลาด' });
      } else {
        setMessage({
          type: 'success',
          text: `จองสำเร็จ! รหัสอ้างอิง ${data.bookingCode} | รหัส PIN เข้าห้องของคุณคือ ${data.pinCode}`,
        });
        setPurpose('');
        fetchData();
      }
    } catch {
      setMessage({ type: 'error', text: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้' });
    } finally {
      setLoading(false);
    }
  };

  const handleRemoteUnlock = async (targetRoomId: string, bookingId: string) => {
    setUnlockingId(bookingId);
    setMessage(null);

    try {
      const res = await fetch('/api/access/remote-unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: targetRoomId, bookingId, isAdmin: false }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'ปลดล็อคไม่สำเร็จ' });
      } else {
        setMessage({ type: 'success', text: data.message || 'ส่งคำสั่งปลดล็อคประตูเรียบร้อย' });
        fetchData();
      }
    } catch {
      setMessage({ type: 'error', text: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' });
    } finally {
      setUnlockingId(null);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setCancellingId(bookingId);
    setMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cancelledReason: 'ยกเลิกโดยผู้ใช้งาน' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'ยกเลิกไม่สำเร็จ' });
      } else {
        setMessage({ type: 'success', text: `ยกเลิกรายการจอง ${data.bookingCode} เรียบร้อยแล้ว` });
        fetchData();
      }
    } catch {
      setMessage({ type: 'error', text: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' });
    } finally {
      setCancellingId(null);
    }
  };

  if (authChecking || !user) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center">
        กำลังตรวจสอบสิทธิ์การใช้งาน...
      </main>
    );
  }

  const selectedRoom = rooms.find((r) => r.id === roomId);
  const selectedRoomBusySlots = busySlots.filter((s) => s.roomId === roomId);

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Top Navigation Bar */}
        <header className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 pb-6 gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white tracking-tight">
              Co-Work Smart Lock System
            </h1>
            <p className="text-slate-400 text-sm mt-1">
              ระบบจองห้องประชุมและควบคุมกลอนประตูอัจฉริยะ (PIN Keypad + MQTT Remote)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs">
              <span className="text-slate-400">ผู้ใช้งาน: </span>
              <span className="font-semibold text-white">{user.fullName}</span>
              <span
                className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  user.role === 'ADMIN'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-cyan-500/20 text-cyan-300'
                }`}
              >
                {user.role}
              </span>
            </div>

            {user.role === 'ADMIN' && (
              <Link
                href="/admin"
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm px-4 py-2 rounded-xl transition"
              >
                หน้าจัดการ Admin
              </Link>
            )}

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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Column 1: ฟอร์มจองห้องประชุม */}
          <div className="space-y-6">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
              <h2 className="text-xl font-semibold text-white">จองห้องประชุม</h2>

              {rooms.length === 0 ? (
                <div className="bg-amber-950/40 border border-amber-500/30 rounded-xl p-4 text-sm text-amber-200">
                  ยังไม่มีข้อมูลห้องในระบบ กรุณาติดต่อ Admin เพื่อเพิ่มห้องประชุม
                </div>
              ) : (
                <form onSubmit={handleCreateBooking} className="space-y-4">
                  <div>
                    <label className="block text-sm text-slate-400 mb-1">เลือกห้อง</label>
                    <select
                      value={roomId}
                      onChange={(e) => setRoomId(e.target.value)}
                      required
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-cyan-500"
                    >
                      {rooms.map((r) => (
                        <option
                          key={r.id}
                          value={r.id}
                          disabled={r.status !== 'AVAILABLE'}
                        >
                          [{r.code}] {r.name} (จุได้ {r.capacity} คน)
                          {r.status !== 'AVAILABLE' ? ` - ${r.status}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedRoom && (
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-slate-300">
                        <span>{selectedRoom.floor || 'โซน Co-Working'}</span>
                        <span className="text-cyan-400 font-mono">{selectedRoom.code}</span>
                      </div>
                      {selectedRoom.amenities?.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {selectedRoom.amenities.map((item) => (
                            <span
                              key={item}
                              className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-[11px]"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-sm text-slate-400 mb-1">
                        หัวข้อการใช้งาน
                      </label>
                      <input
                        type="text"
                        placeholder="เช่น ประชุมโปรเจกต์"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-slate-400 mb-1">จำนวนคน</label>
                      <input
                        type="number"
                        min={1}
                        max={selectedRoom?.capacity || 20}
                        required
                        value={attendees}
                        onChange={(e) => setAttendees(Number(e.target.value))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-slate-400 mb-1">เวลาเริ่ม</label>
                    <input
                      type="datetime-local"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm text-slate-400 mb-1">เวลาสิ้นสุด</label>
                    <input
                      type="datetime-local"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || selectedRoom?.status !== 'AVAILABLE'}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold py-2.5 rounded-lg transition cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'กำลังสร้างรหัส PIN...' : 'ยืนยันการจอง & รับรหัส PIN'}
                  </button>
                </form>
              )}
            </section>

            {/* ช่วงเวลาที่ถูกจองแล้วของห้องที่เลือก */}
            {selectedRoom && (
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-200">
                  ช่วงเวลาที่ถูกจองแล้ว ({selectedRoom.code})
                </h3>
                {selectedRoomBusySlots.length === 0 ? (
                  <p className="text-xs text-emerald-400">
                    ห้องว่างตลอดทั้งวัน ยังไม่มีรายการจองล่วงหน้า
                  </p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {selectedRoomBusySlots.map((slot) => (
                      <li
                        key={slot.id}
                        className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between text-slate-300"
                      >
                        <span>
                          {new Date(slot.startTime).toLocaleString('th-TH', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}{' '}
                          -{' '}
                          {new Date(slot.endTime).toLocaleTimeString('th-TH', {
                            timeStyle: 'short',
                          })}
                        </span>
                        <span className="text-amber-400 font-medium">ไม่ว่าง</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          {/* Column 2 & 3: รายการจองของฉัน + Access Logs */}
          <div className="lg:col-span-2 space-y-8">
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">
                  {user.role === 'ADMIN' ? 'รายการจองทั้งหมด (มุมมองเจ้าของ)' : 'รายการจองของฉัน'}
                </h2>
                <span className="text-xs text-slate-400">
                  เข้าห้องก่อนเวลาได้ 10 นาที
                </span>
              </div>

              {bookings.length === 0 ? (
                <p className="text-slate-500 text-sm">ยังไม่มีรายการจองในระบบ</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {bookings.map((b) => {
                    const isCancelled = b.status === 'CANCELLED' || b.status === 'COMPLETED';
                    return (
                      <div
                        key={b.id}
                        className={`border rounded-xl p-4 flex flex-col justify-between gap-4 ${
                          isCancelled
                            ? 'bg-slate-900/40 border-slate-800 opacity-60'
                            : 'bg-slate-800/70 border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-cyan-400">
                              [{b.room.code}] {b.room.name}
                            </span>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                b.status === 'ACTIVE'
                                  ? 'bg-cyan-500/20 text-cyan-300'
                                  : b.status === 'CONFIRMED'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-700 text-slate-300'
                              }`}
                            >
                              {b.status}
                            </span>
                          </div>

                          <p className="text-xs text-slate-400 font-mono mt-0.5">
                            {b.bookingCode} • ผู้จอง: {b.userName} ({b.attendees} คน)
                          </p>
                          {b.purpose && (
                            <p className="text-xs text-slate-300 mt-1">หัวข้อ: {b.purpose}</p>
                          )}
                          <p className="text-xs text-slate-400 mt-1">
                            {new Date(b.startTime).toLocaleString('th-TH', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}{' '}
                            -{' '}
                            {new Date(b.endTime).toLocaleTimeString('th-TH', {
                              timeStyle: 'short',
                            })}
                          </p>

                          <div className="mt-3 bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-center">
                            <span className="text-xs text-slate-400 block">
                              รหัส PIN 6 หลัก (กด # ยืนยันที่หน้าห้อง)
                            </span>
                            <span className="text-2xl font-mono font-bold tracking-widest text-white">
                              {isCancelled ? '••••••' : b.pinCode}
                            </span>
                          </div>
                        </div>

                        {!isCancelled && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleRemoteUnlock(b.room.id, b.id)}
                              disabled={unlockingId === b.id}
                              className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2 rounded-lg text-xs transition cursor-pointer disabled:opacity-50"
                            >
                              {unlockingId === b.id ? 'กำลังปลดล็อค...' : 'ปลดล็อคผ่านเว็บ'}
                            </button>
                            <button
                              onClick={() => handleCancelBooking(b.id)}
                              disabled={cancellingId === b.id}
                              className="bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-medium px-3 py-2 rounded-lg text-xs transition cursor-pointer disabled:opacity-50"
                            >
                              {cancellingId === b.id ? '...' : 'ยกเลิก'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ประวัติการเข้าห้องของฉัน */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">ประวัติการเข้าห้องของฉัน</h2>
                <span className="text-xs text-slate-400">อัปเดตอัตโนมัติทุก 5 วิ</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-2">เวลา</th>
                      <th className="pb-2">ห้อง</th>
                      <th className="pb-2">วิธีเข้า</th>
                      <th className="pb-2">รายละเอียด</th>
                      <th className="pb-2">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2.5 text-slate-400 text-xs">
                          {new Date(log.timestamp).toLocaleTimeString('th-TH')}
                        </td>
                        <td className="py-2.5 text-slate-200">{log.room.name}</td>
                        <td className="py-2.5 font-mono text-xs text-cyan-400">{log.method}</td>
                        <td className="py-2.5 text-slate-300 text-xs">{log.detail || '-'}</td>
                        <td className="py-2.5">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${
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
                        <td colSpan={5} className="py-4 text-center text-slate-500">
                          ยังไม่มีประวัติการปลดล็อคประตู
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
