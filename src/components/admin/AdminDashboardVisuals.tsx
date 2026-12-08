'use client';

import React, { useMemo } from 'react';
import { MemberUser, Lecture, MemberLoginLog } from '@/types';
import {
  CalendarCheck2,
  Users,
  FileSpreadsheet,
  ArrowUpRight,
  Radio,
  CheckCircle2,
  Clock,
  Video,
  Download,
  UserCheck,
  TrendingUp,
  BarChart3,
  PieChart,
  Award,
  Layers,
  Sparkles,
} from 'lucide-react';

// 출석 API에서 반환하는 강의실별 출석 요약 타입
export interface AdminRoomSummary {
  lectureId: string;
  title: string;
  category: string;
  startTime?: string;
  activeCount: number;
  waitingCount?: number;
  maxAttendees: number;
  attendanceActive: boolean;
  checkedInCount?: number;
  checkedInUsers?: Array<{
    userId: string;
    userName: string;
    phoneNumber: string;
    role: string;
    checkedAt: string;
  }>;
}

export type MainAdminPart = 'attendance' | 'members' | 'monitoring';

// ==========================================
// 공용 SVG 멀티 세그먼트 도넛 차트 컴포넌트
// ==========================================
interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

function MultiDonutChart({
  segments,
  size = 112,
  strokeWidth = 13,
  centerTitle,
  centerSub,
}: {
  segments: DonutSegment[];
  size?: number;
  strokeWidth?: number;
  centerTitle: string;
  centerSub?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  let accumulatedRatio = 0;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        {/* 배경 트랙 */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="#F1F5F9"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          segments.map((seg, idx) => {
            if (seg.value <= 0) return null;
            const ratio = seg.value / total;
            const dashLength = Math.max(0, ratio * circumference - (segments.filter((s) => s.value > 0).length > 1 ? 1.5 : 0));
            const dashOffset = -accumulatedRatio * circumference;
            accumulatedRatio += ratio;

            return (
              <circle
                key={`${seg.label}-${idx}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-all duration-700 ease-out"
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span className="text-lg font-black text-gray-950 leading-none tracking-tight">
          {centerTitle}
        </span>
        {centerSub && (
          <span className="text-[10px] font-semibold text-gray-400 mt-1 leading-tight">
            {centerSub}
          </span>
        )}
      </div>
    </div>
  );
}

// ==========================================
// 유틸: 생년월일 문자열로부터 연령대 추출
// ==========================================
function getAgeDecade(birthDate?: string): string {
  if (!birthDate) return '기타';
  const digits = birthDate.replace(/\D/g, '');
  let year = 0;
  if (digits.length >= 8) {
    year = parseInt(digits.slice(0, 4), 10);
  } else if (digits.length >= 6) {
    const yy = parseInt(digits.slice(0, 2), 10);
    year = yy > 30 ? 1900 + yy : 2000 + yy;
  } else if (/^\d{4}/.test(birthDate.trim())) {
    year = parseInt(birthDate.trim().slice(0, 4), 10);
  }
  if (!year || year < 1930 || year > 2020) return '기타';
  const currentYear = new Date().getFullYear();
  const age = currentYear - year;
  if (age < 30) return '20대 이하';
  if (age < 40) return '30대';
  if (age < 50) return '40대';
  if (age < 60) return '50대';
  return '60대+';
}

// 유틸: 로그에서 줄바꿈 기준 항목 수 계산
function countLogItems(field?: string): number {
  if (!field || field.trim() === '-' || !field.trim()) return 0;
  return field
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== '-').length;
}

// 유틸: 대괄호 안의 강의명/자료명 추출 (예: "2026-10-12 19:30 [바이브 코딩] 입장" -> "바이브 코딩")
function extractBracketTitles(field?: string): string[] {
  if (!field || field.trim() === '-') return [];
  const matches: string[] = [];
  const regex = /\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(field)) !== null) {
    if (m[1]?.trim()) matches.push(m[1].trim());
  }
  return matches;
}

// ==========================================
// 1. 첫 화면: 메인 3개 파트 수치 시각화 카드 그리드
// ==========================================
interface AdminOverviewGridProps {
  users: MemberUser[];
  lectures: Lecture[];
  rooms: AdminRoomSummary[];
  loginLogs: MemberLoginLog[];
  extraMonitoring?: {
    reviewCount: number;
    questionCount: number;
    commentCount: number;
    attendanceCount: number;
  };
  loading?: boolean;
  onSelectPart: (part: MainAdminPart) => void;
}

export function AdminOverviewGrid({
  users,
  lectures,
  rooms,
  loginLogs,
  extraMonitoring,
  loading,
  onSelectPart,
}: AdminOverviewGridProps) {
  // --- [파트 1: 강의별 출석현황 데이터 집계] ---
  const attendanceMetrics = useMemo(() => {
    const sourceRooms: AdminRoomSummary[] =
      rooms.length > 0
        ? rooms
        : lectures.map((lec) => ({
            lectureId: lec.id,
            title: lec.title,
            category: lec.category,
            startTime: lec.startTime,
            activeCount: 0,
            waitingCount: 0,
            maxAttendees: lec.maxAttendees ?? 30,
            attendanceActive: false,
            checkedInCount: 0,
          }));

    const totalLectures = sourceRooms.length;
    const liveRooms = sourceRooms.filter((r) => r.attendanceActive).length;
    const totalCheckedIn = sourceRooms.reduce(
      (sum, r) => sum + (r.checkedInCount ?? r.checkedInUsers?.length ?? 0),
      0
    );
    const totalEntered = sourceRooms.reduce((sum, r) => sum + (r.activeCount || 0), 0);
    const totalCapacity = sourceRooms.reduce(
      (sum, r) => sum + (r.maxAttendees && r.maxAttendees > 0 ? r.maxAttendees : 30),
      0
    );

    // 카테고리별 강의 수 집계
    const catMap: Record<string, number> = {};
    sourceRooms.forEach((r) => {
      const cat = r.category || '기타';
      catMap[cat] = (catMap[cat] || 0) + 1;
    });
    const catColors = ['#4A85F6', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899'];
    const categorySegments = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, value], i) => ({
        label,
        value,
        color: catColors[i % catColors.length],
      }));

    // 출석 및 입장 활발한 상위 4개 강의
    const topRooms = [...sourceRooms]
      .sort((a, b) => {
        const scoreA = (a.checkedInCount || 0) * 2 + (a.activeCount || 0) + (a.attendanceActive ? 5 : 0);
        const scoreB = (b.checkedInCount || 0) * 2 + (b.activeCount || 0) + (b.attendanceActive ? 5 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 4);

    return {
      totalLectures,
      liveRooms,
      totalCheckedIn,
      totalEntered,
      totalCapacity,
      categorySegments,
      topRooms,
    };
  }, [rooms, lectures]);

  // --- [파트 2: 회원 승인 및 등급 데이터 집계] ---
  const memberMetrics = useMemo(() => {
    const total = users.length;
    const approved = users.filter((u) => u.status === 'approved').length;
    const pending = users.filter((u) => u.status === 'pending').length;
    const rejected = users.filter((u) => u.status === 'rejected' || u.status === 'blocked').length;

    const adminCnt = users.filter((u) => u.role === 'admin').length;
    const vipCnt = users.filter((u) => u.role === 'vip').length;
    const regularCnt = users.filter((u) => u.role === 'regular').length;
    const guestCnt = users.filter((u) => u.role === 'guest').length;

    const approvalRate = total > 0 ? Math.round((approved / total) * 100) : 0;

    // 연령대 분포 미니 히스토그램
    const ageOrder = ['20대 이하', '30대', '40대', '50대', '60대+'];
    const ageCounts: Record<string, number> = {
      '20대 이하': 0,
      '30대': 0,
      '40대': 0,
      '50대': 0,
      '60대+': 0,
    };
    users.forEach((u) => {
      const dec = getAgeDecade(u.birthDate);
      if (ageCounts[dec] !== undefined) ageCounts[dec] += 1;
    });
    const maxAgeCnt = Math.max(1, ...Object.values(ageCounts));
    const ageBars = ageOrder.map((label) => ({
      label,
      count: ageCounts[label],
      heightPct: Math.round((ageCounts[label] / maxAgeCnt) * 100),
    }));

    const roleSegments: DonutSegment[] = [
      { label: 'VIP 회원', value: vipCnt, color: '#4A85F6' },
      { label: '정회원', value: regularCnt, color: '#10B981' },
      { label: '준회원/대기', value: guestCnt, color: '#F59E0B' },
      { label: '관리자', value: adminCnt, color: '#111827' },
    ];

    return {
      total,
      approved,
      pending,
      rejected,
      adminCnt,
      vipCnt,
      regularCnt,
      guestCnt,
      approvalRate,
      roleSegments,
      ageBars,
    };
  }, [users]);

  // --- [파트 3: 구글 시트 실시간 모니터링 데이터 집계] ---
  const sheetMetrics = useMemo(() => {
    const loginCount = loginLogs.length;
    let roomEntryCount = 0;
    let downloadCount = 0;
    const userActCounter: Record<string, number> = {};

    // 시간대 슬롯 (6개 구간: 00-04, 04-08, 08-12, 12-16, 16-20, 20-24)
    const timeSlots = [
      { label: '새벽', count: 0 },
      { label: '오전', count: 0 },
      { label: '낮', count: 0 },
      { label: '오후', count: 0 },
      { label: '저녁', count: 0 },
      { label: '심야', count: 0 },
    ];

    loginLogs.forEach((log) => {
      const rCnt = countLogItems(log.roomStatus);
      const dCnt = countLogItems(log.downloadStatus);
      roomEntryCount += rCnt;
      downloadCount += dCnt;
      if (log.userName) {
        const u = log.userName.trim();
        userActCounter[u] = (userActCounter[u] || 0) + 1 + rCnt + dCnt;
      }

      // 시간 추출 (예: 2026-10-20 19:42:11)
      const timeMatch = (log.loginAt || '').match(/(\d{1,2}):\d{2}/);
      if (timeMatch) {
        const hour = parseInt(timeMatch[1], 10);
        if (hour >= 0 && hour < 5) timeSlots[0].count += 1;
        else if (hour >= 5 && hour < 10) timeSlots[1].count += 1;
        else if (hour >= 10 && hour < 14) timeSlots[2].count += 1;
        else if (hour >= 14 && hour < 18) timeSlots[3].count += 1;
        else if (hour >= 18 && hour < 22) timeSlots[4].count += 1;
        else timeSlots[5].count += 1;
      }
    });

    const roomCheckedTotal = rooms.reduce(
      (s, r) => s + (r.checkedInCount ?? r.checkedInUsers?.length ?? 0),
      0
    );
    const attTotal = Math.max(roomCheckedTotal, extraMonitoring?.attendanceCount || 0);
    const feedbackTotal =
      (extraMonitoring?.reviewCount || 0) +
      (extraMonitoring?.questionCount || 0) +
      (extraMonitoring?.commentCount || 0);

    const learningTotal = roomEntryCount + attTotal;
    const totalEvents = loginCount + learningTotal + downloadCount + feedbackTotal;
    const uniqueUserCount = Object.keys(userActCounter).length;
    const returningCount = Object.values(userActCounter).filter((c) => c >= 2).length;
    const retentionRate =
      uniqueUserCount > 0 ? Math.round((returningCount / uniqueUserCount) * 100) : 0;
    const estimatedManHours = ((Math.max(learningTotal, attendanceMetrics.totalEntered) * 45) / 60).toFixed(1);

    const maxSlot = Math.max(1, ...timeSlots.map((s) => s.count));

    const activitySegments: DonutSegment[] = [
      { label: '접속 로그인', value: loginCount, color: '#3B82F6' },
      { label: '수강·출석', value: learningTotal, color: '#8B5CF6' },
      { label: '교안 다운로드', value: downloadCount, color: '#10B981' },
      { label: '후기·멘토링', value: feedbackTotal, color: '#F59E0B' },
    ];

    return {
      loginCount,
      roomEntryCount,
      learningTotal,
      downloadCount,
      feedbackTotal,
      totalEvents,
      uniqueUserCount,
      retentionRate,
      estimatedManHours,
      activitySegments,
      timeSlots: timeSlots.map((s) => ({
        ...s,
        pct: Math.round((s.count / maxSlot) * 100),
      })),
      recentLogs: loginLogs.slice(0, 2),
    };
  }, [loginLogs, rooms, extraMonitoring, attendanceMetrics.totalEntered]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* ======================================================== */}
      {/* 메인 카드 1: 강의별 출석현황 그리드 */}
      {/* ======================================================== */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectPart('attendance')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectPart('attendance');
        }}
        className="group relative flex flex-col justify-between rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm hover:shadow-xl hover:border-carrot/60 hover:-translate-y-1 transition-all duration-200 cursor-pointer overflow-hidden"
      >
        {/* 상단 포인트 그라데이션 바 */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-carrot via-blue-400 to-emerald-400" />

        <div className="space-y-5">
          {/* 카드 헤더 */}
          <div className="flex items-start justify-between gap-2 pt-1">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-carrot text-[10px] font-extrabold tracking-wider">
                  PART 01
                </span>
                {attendanceMetrics.liveRooms > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-carrot text-white text-[10px] font-bold animate-pulse">
                    <Radio className="w-2.5 h-2.5" />
                    출석 진행 {attendanceMetrics.liveRooms}개
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-semibold">
                    전체 {attendanceMetrics.totalLectures}개 강의
                  </span>
                )}
              </div>
              <h2 className="text-lg font-extrabold text-gray-950 group-hover:text-carrot transition-colors flex items-center gap-1.5">
                <CalendarCheck2 className="w-5 h-5 text-carrot shrink-0" />
                <span>강의별 출석현황 그리드</span>
              </h2>
            </div>

            <div className="w-9 h-9 rounded-2xl bg-gray-50 group-hover:bg-carrot group-hover:text-white text-gray-500 flex items-center justify-center transition-colors shrink-0 shadow-sm">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>

          {/* 핵심 수치 + 도넛 시각화 */}
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-blue-50/40 border border-blue-100/70">
            <MultiDonutChart
              segments={
                attendanceMetrics.categorySegments.length > 0
                  ? attendanceMetrics.categorySegments
                  : [{ label: '강의', value: 1, color: '#4A85F6' }]
              }
              size={104}
              strokeWidth={12}
              centerTitle={`${attendanceMetrics.totalLectures}강`}
              centerSub="카테고리 분포"
            />

            <div className="flex-1 grid grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                <p className="text-[10px] font-semibold text-gray-400">누적 출석완료</p>
                <p className="text-lg font-black text-emerald-600 mt-0.5">
                  {attendanceMetrics.totalCheckedIn}
                  <span className="text-[11px] font-semibold text-gray-400 ml-0.5">명</span>
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                <p className="text-[10px] font-semibold text-gray-400">현재 입장인원</p>
                <p className="text-lg font-black text-carrot mt-0.5">
                  {attendanceMetrics.totalEntered}
                  <span className="text-[11px] font-semibold text-gray-400 ml-0.5">명</span>
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                <p className="text-[10px] font-semibold text-gray-400">실시간 세션</p>
                <p className="text-sm font-extrabold text-gray-900 mt-0.5">
                  {attendanceMetrics.liveRooms}개 활성
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-gray-100 shadow-sm">
                <p className="text-[10px] font-semibold text-gray-400">총 수용 정원</p>
                <p className="text-sm font-extrabold text-gray-900 mt-0.5">
                  {attendanceMetrics.totalCapacity}석
                </p>
              </div>
            </div>
          </div>

          {/* 강의별 실시간 출석 / 입장 비교 바 차트 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-gray-700 flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5 text-carrot" />
                주요 강의별 출석 · 입장 현황
              </span>
              <span className="flex items-center gap-2 text-[10px] text-gray-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  출석
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-carrot" />
                  입장
                </span>
              </span>
            </div>

            <div className="space-y-2">
              {attendanceMetrics.topRooms.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">
                  {loading ? '데이터 불러오는 중...' : '등록된 강의가 없습니다.'}
                </p>
              ) : (
                attendanceMetrics.topRooms.map((room) => {
                  const cap = room.maxAttendees && room.maxAttendees > 0 ? room.maxAttendees : 30;
                  const checked = room.checkedInCount ?? room.checkedInUsers?.length ?? 0;
                  const entered = room.activeCount || 0;
                  const checkedPct = Math.min(100, Math.round((checked / cap) * 100));
                  const enteredPct = Math.min(100, Math.round((entered / cap) * 100));

                  return (
                    <div key={room.lectureId} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-semibold text-gray-800 truncate flex items-center gap-1">
                          {room.attendanceActive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-carrot animate-ping shrink-0" />
                          )}
                          <span className="truncate">{room.title}</span>
                        </span>
                        <span className="text-[10px] font-bold text-gray-500 shrink-0">
                          출석 <strong className="text-emerald-600">{checked}</strong> · 입장{' '}
                          <strong className="text-carrot">{entered}</strong>/{cap}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden flex gap-0.5">
                        <div
                          className="h-full bg-emerald-500 rounded-l-full transition-all duration-500"
                          style={{ width: `${Math.max(checked > 0 ? 6 : 0, checkedPct)}%` }}
                        />
                        <div
                          className="h-full bg-carrot/80 rounded-r-full transition-all duration-500"
                          style={{ width: `${Math.max(entered > 0 ? 6 : 0, enteredPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* 하단 클릭 유도 바 */}
        <div className="mt-5 pt-3.5 border-t border-gray-100 flex items-center justify-between text-xs">
          <span className="text-gray-500 font-medium">
            전체 {attendanceMetrics.totalLectures}개 강의 그리드 &amp; 출석 명부
          </span>
          <span className="font-bold text-carrot group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
            <span>상세 페이지 열기</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 메인 카드 2: 회원 승인 및 등급 관리 */}
      {/* ======================================================== */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectPart('members')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectPart('members');
        }}
        className="group relative flex flex-col justify-between rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm hover:shadow-xl hover:border-emerald-400/70 hover:-translate-y-1 transition-all duration-200 cursor-pointer overflow-hidden"
      >
        {/* 상단 포인트 그라데이션 바 */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-carrot" />

        <div className="space-y-5">
          {/* 카드 헤더 */}
          <div className="flex items-start justify-between gap-2 pt-1">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-extrabold tracking-wider">
                  PART 02
                </span>
                {memberMetrics.pending > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold animate-pulse">
                    승인 대기 {memberMetrics.pending}명
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                    승인율 {memberMetrics.approvalRate}%
                  </span>
                )}
              </div>
              <h2 className="text-lg font-extrabold text-gray-950 group-hover:text-emerald-600 transition-colors flex items-center gap-1.5">
                <Users className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>회원 승인 및 등급 관리</span>
              </h2>
            </div>

            <div className="w-9 h-9 rounded-2xl bg-gray-50 group-hover:bg-emerald-600 group-hover:text-white text-gray-500 flex items-center justify-center transition-colors shrink-0 shadow-sm">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>

          {/* 등급 도넛 차트 + 등급별 비중 바 */}
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-emerald-50/40 border border-emerald-100/70">
            <MultiDonutChart
              segments={memberMetrics.roleSegments}
              size={104}
              strokeWidth={12}
              centerTitle={`${memberMetrics.total}명`}
              centerSub="전체 등록회원"
            />

            <div className="flex-1 space-y-2">
              {memberMetrics.roleSegments.map((seg) => {
                const pct =
                  memberMetrics.total > 0
                    ? Math.round((seg.value / memberMetrics.total) * 100)
                    : 0;
                return (
                  <div key={seg.label} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 font-semibold text-gray-700">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        {seg.label}
                      </span>
                      <span className="font-bold text-gray-900">
                        {seg.value}명{' '}
                        <span className="text-[10px] text-gray-400 font-normal">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(seg.value > 0 ? 5 : 0, pct)}%`,
                          backgroundColor: seg.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 승인 상태 3분할 칩 + 연령대 미니 히스토그램 */}
          <div className="grid grid-cols-12 gap-3 items-end">
            <div className="col-span-5 space-y-1.5">
              <p className="text-[11px] font-bold text-gray-700">승인 처리 현황</p>
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-emerald-50/80 text-emerald-800 font-semibold">
                  <span>승인 완료</span>
                  <strong>{memberMetrics.approved}명</strong>
                </div>
                <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">
                  <span>승인 대기</span>
                  <strong>{memberMetrics.pending}명</strong>
                </div>
                <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-gray-50 text-gray-600 font-semibold">
                  <span>반려/기타</span>
                  <strong>{memberMetrics.rejected}명</strong>
                </div>
              </div>
            </div>

            <div className="col-span-7 p-2.5 rounded-xl bg-gray-50/80 border border-gray-100">
              <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 mb-2">
                <span>연령대 분포</span>
                <span className="text-emerald-600">실시간</span>
              </div>
              <div className="flex items-end justify-between gap-1.5 h-16 pt-2">
                {memberMetrics.ageBars.map((bar) => (
                  <div key={bar.label} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-[9px] font-bold text-gray-600 leading-none">
                      {bar.count}
                    </span>
                    <div className="w-full h-9 bg-gray-200/70 rounded-t-md flex items-end overflow-hidden">
                      <div
                        className="w-full bg-emerald-500 rounded-t-md transition-all duration-500"
                        style={{ height: `${Math.max(bar.count > 0 ? 18 : 4, bar.heightPct)}%` }}
                      />
                    </div>
                    <span className="text-[9px] text-gray-400 font-medium whitespace-nowrap">
                      {bar.label.replace(' 이하', '')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 하단 클릭 유도 바 */}
        <div className="mt-5 pt-3.5 border-t border-gray-100 flex items-center justify-between text-xs">
          <span className="text-gray-500 font-medium">
            원클릭 승인 · 반려 메일 · 등급 변경
          </span>
          <span className="font-bold text-emerald-600 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
            <span>상세 페이지 열기</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 메인 카드 3: 구글 시트 실시간 모니터링 */}
      {/* ======================================================== */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectPart('monitoring')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectPart('monitoring');
        }}
        className="group relative flex flex-col justify-between rounded-3xl border border-gray-200/90 bg-white p-6 shadow-sm hover:shadow-xl hover:border-indigo-400/70 hover:-translate-y-1 transition-all duration-200 cursor-pointer overflow-hidden"
      >
        {/* 상단 포인트 그라데이션 바 */}
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-blue-500" />

        <div className="space-y-5">
          {/* 카드 헤더 */}
          <div className="flex items-start justify-between gap-2 pt-1">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-extrabold tracking-wider">
                  PART 03
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  시트 DB 실시간 연동
                </span>
              </div>
              <h2 className="text-lg font-extrabold text-gray-950 group-hover:text-indigo-600 transition-colors flex items-center gap-1.5">
                <FileSpreadsheet className="w-5 h-5 text-indigo-600 shrink-0" />
                <span>구글 시트 실시간 모니터링</span>
              </h2>
            </div>

            <div className="w-9 h-9 rounded-2xl bg-gray-50 group-hover:bg-indigo-600 group-hover:text-white text-gray-500 flex items-center justify-center transition-colors shrink-0 shadow-sm">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>

          {/* 활동 도넛 차트 + 3대 활동 지표 */}
          <div className="flex items-center gap-4 p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-indigo-50/40 border border-indigo-100/70">
            <MultiDonutChart
              segments={
                sheetMetrics.totalEvents > 0
                  ? sheetMetrics.activitySegments
                  : [{ label: '대기', value: 1, color: '#6366F1' }]
              }
              size={104}
              strokeWidth={12}
              centerTitle={`${sheetMetrics.totalEvents}건`}
              centerSub="5개 시트 통합"
            />

            <div className="flex-1 space-y-1.5">
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white border border-gray-100">
                <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                  접속 로그인
                </span>
                <span className="text-xs font-black text-gray-900">
                  {sheetMetrics.loginCount}건
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white border border-gray-100">
                <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-purple-500" />
                  강의수강 · 출석
                </span>
                <span className="text-xs font-black text-purple-700">
                  {sheetMetrics.learningTotal}건
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white border border-gray-100">
                <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  교안 다운로드
                </span>
                <span className="text-xs font-black text-emerald-700">
                  {sheetMetrics.downloadCount}건
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white border border-gray-100">
                <span className="text-[11px] font-semibold text-gray-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  만족도 · 멘토링
                </span>
                <span className="text-xs font-black text-amber-700">
                  {sheetMetrics.feedbackTotal}건
                </span>
              </div>
            </div>
          </div>

          {/* 교육사업 핵심 증빙 지표 미니 배지 + 시간대별 접속 분포 차트 */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div className="px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 flex items-center justify-between">
                <span className="text-[10px] font-bold text-indigo-700">누적 학습시수</span>
                <strong className="text-xs font-black text-indigo-950">
                  {sheetMetrics.estimatedManHours}h
                </strong>
              </div>
              <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
                <span className="text-[10px] font-bold text-emerald-700">재참여 리텐션</span>
                <strong className="text-xs font-black text-emerald-950">
                  {sheetMetrics.retentionRate}%
                </strong>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-gray-50/80 border border-gray-100">
              <div className="flex items-center justify-between text-[11px] mb-2">
                <span className="font-bold text-gray-700 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
                  시간대별 학습 골든타임 패턴
                </span>
                <span className="text-[10px] text-gray-400">24시간 구간</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5 items-end h-12 pt-1">
                {sheetMetrics.timeSlots.map((slot) => (
                  <div key={slot.label} className="flex flex-col items-center gap-1">
                    <div className="w-full h-7 bg-indigo-100/70 rounded-t-md flex items-end overflow-hidden">
                      <div
                        className="w-full bg-indigo-500 rounded-t-md transition-all duration-500"
                        style={{ height: `${Math.max(slot.count > 0 ? 20 : 6, slot.pct)}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-semibold text-gray-500">
                      {slot.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 하단 클릭 유도 바 */}
        <div className="mt-5 pt-3.5 border-t border-gray-100 flex items-center justify-between text-xs">
          <span className="text-gray-500 font-medium">
            교육사업 성과분석 · CSV 증빙 추출
          </span>
          <span className="font-bold text-indigo-600 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
            <span>상세 페이지 열기</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 2. 상세 뷰 상단: 강의별 출석 다차원 분석 패널
// ==========================================
export function AttendanceAnalyticsPanel({
  rooms,
  lectures,
  totalMembers,
}: {
  rooms: AdminRoomSummary[];
  lectures: Lecture[];
  totalMembers: number;
}) {
  const analysis = useMemo(() => {
    const list: AdminRoomSummary[] =
      rooms.length > 0
        ? rooms
        : lectures.map((l) => ({
            lectureId: l.id,
            title: l.title,
            category: l.category,
            activeCount: 0,
            maxAttendees: l.maxAttendees ?? 30,
            attendanceActive: false,
            checkedInCount: 0,
          }));

    const catStats: Record<
      string,
      { count: number; entered: number; checked: number; capacity: number }
    > = {};
    list.forEach((r) => {
      const cat = r.category || '기타';
      if (!catStats[cat]) {
        catStats[cat] = { count: 0, entered: 0, checked: 0, capacity: 0 };
      }
      catStats[cat].count += 1;
      catStats[cat].entered += r.activeCount || 0;
      catStats[cat].checked += r.checkedInCount ?? r.checkedInUsers?.length ?? 0;
      catStats[cat].capacity += r.maxAttendees && r.maxAttendees > 0 ? r.maxAttendees : 30;
    });

    const categories = Object.entries(catStats).sort((a, b) => b[1].count - a[1].count);
    const maxCatLectures = Math.max(1, ...categories.map(([, v]) => v.count));

    const rankedRooms = [...list]
      .sort(
        (a, b) =>
          (b.checkedInCount || 0) +
          (b.activeCount || 0) -
          ((a.checkedInCount || 0) + (a.activeCount || 0))
      )
      .slice(0, 6);

    const totalChecked = list.reduce(
      (s, r) => s + (r.checkedInCount ?? r.checkedInUsers?.length ?? 0),
      0
    );
    const totalEntered = list.reduce((s, r) => s + (r.activeCount || 0), 0);
    const liveCount = list.filter((r) => r.attendanceActive).length;

    return {
      totalRooms: list.length,
      totalChecked,
      totalEntered,
      liveCount,
      categories,
      maxCatLectures,
      rankedRooms,
    };
  }, [rooms, lectures]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 좌측: 출석 & 강의실 점유 요약 도넛 + KPI */}
      <div className="lg:col-span-4 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm flex flex-col justify-between space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-carrot" />
            <span>전체 강의 출석 · 세션 요약</span>
          </h3>
          <span className="text-[11px] text-gray-400 font-medium">전체 회원 {totalMembers}명 기준</span>
        </div>

        <div className="flex items-center gap-4">
          <MultiDonutChart
            segments={[
              { label: '출석 진행 중', value: analysis.liveCount, color: '#4A85F6' },
              {
                label: '대기 강의',
                value: Math.max(0, analysis.totalRooms - analysis.liveCount),
                color: '#CBD5E1',
              },
            ]}
            size={100}
            strokeWidth={12}
            centerTitle={`${analysis.liveCount}/${analysis.totalRooms}`}
            centerSub="활성 세션"
          />

          <div className="flex-1 space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 flex items-center justify-between">
              <span className="text-emerald-800 font-semibold">누적 출석체크</span>
              <strong className="text-emerald-700 font-black text-sm">{analysis.totalChecked}명</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-center justify-between">
              <span className="text-blue-900 font-semibold">현재 강의실 입장</span>
              <strong className="text-carrot font-black text-sm">{analysis.totalEntered}명</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 중앙: 카테고리별 강의 및 참여 현황 */}
      <div className="lg:col-span-4 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-emerald-600" />
            <span>카테고리별 강의 · 출석 분포</span>
          </h3>
          <span className="text-[10px] text-gray-400">{analysis.categories.length}개 분야</span>
        </div>

        <div className="space-y-2.5">
          {analysis.categories.map(([cat, stat]) => {
            const widthPct = Math.round((stat.count / analysis.maxCatLectures) * 100);
            return (
              <div key={cat} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-gray-800 truncate">{cat}</span>
                  <span className="text-gray-500 shrink-0">
                    <strong>{stat.count}</strong>강 · 출석{' '}
                    <strong className="text-emerald-600">{stat.checked}</strong> · 입장{' '}
                    <strong className="text-carrot">{stat.entered}</strong>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-carrot to-emerald-500 transition-all duration-500"
                    style={{ width: `${Math.max(10, widthPct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 우측: 강의별 참여도 TOP 6 비교 차트 */}
      <div className="lg:col-span-4 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <span>강의별 출석 · 입장 TOP 6</span>
          </h3>
          <span className="text-[10px] text-gray-400">정원 대비 비율</span>
        </div>

        <div className="space-y-2">
          {analysis.rankedRooms.map((r, idx) => {
            const cap = r.maxAttendees && r.maxAttendees > 0 ? r.maxAttendees : 30;
            const checked = r.checkedInCount ?? r.checkedInUsers?.length ?? 0;
            const entered = r.activeCount || 0;
            const totalPct = Math.min(100, Math.round((Math.max(checked, entered) / cap) * 100));
            return (
              <div key={r.lectureId} className="flex items-center gap-2 text-[11px]">
                <span className="w-4 text-[10px] font-black text-gray-400">{idx + 1}</span>
                <span className="w-28 truncate font-semibold text-gray-800" title={r.title}>
                  {r.title}
                </span>
                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-carrot rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(checked + entered > 0 ? 8 : 0, totalPct)}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold text-gray-600 w-14 text-right shrink-0">
                  {checked}명 / {entered}명
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 3. 상세 뷰 상단: 회원 다차원 분석 시각화 패널
// ==========================================
export function MemberAnalyticsPanel({ users }: { users: MemberUser[] }) {
  const stats = useMemo(() => {
    const total = users.length;
    const roleCounts = {
      vip: users.filter((u) => u.role === 'vip').length,
      regular: users.filter((u) => u.role === 'regular').length,
      guest: users.filter((u) => u.role === 'guest').length,
      admin: users.filter((u) => u.role === 'admin').length,
    };

    // 연령대 집계
    const ageBuckets = ['20대 이하', '30대', '40대', '50대', '60대+', '기타'];
    const ageMap: Record<string, number> = {};
    ageBuckets.forEach((b) => (ageMap[b] = 0));
    users.forEach((u) => {
      const dec = getAgeDecade(u.birthDate);
      ageMap[dec] = (ageMap[dec] || 0) + 1;
    });
    const maxAge = Math.max(1, ...Object.values(ageMap));

    // 월별 가입 추이 (최근 6개 월)
    const monthMap: Record<string, number> = {};
    users.forEach((u) => {
      const m = (u.joinedAt || '').trim().slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) {
        monthMap[m] = (monthMap[m] || 0) + 1;
      }
    });
    const months = Object.entries(monthMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6);
    const maxMonth = Math.max(1, ...months.map(([, c]) => c));

    // 주요 직업 TOP 5
    const jobMap: Record<string, number> = {};
    users.forEach((u) => {
      const j = (u.job || '').trim();
      if (j && j !== '-') {
        jobMap[j] = (jobMap[j] || 0) + 1;
      }
    });
    const topJobs = Object.entries(jobMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const maxJob = Math.max(1, ...topJobs.map(([, c]) => c));

    return {
      total,
      roleCounts,
      ageList: ageBuckets.map((label) => ({
        label,
        count: ageMap[label],
        pct: Math.round((ageMap[label] / maxAge) * 100),
      })),
      months: months.map(([month, count]) => ({
        month: month.slice(2), // YY-MM
        count,
        pct: Math.round((count / maxMonth) * 100),
      })),
      topJobs: topJobs.map(([job, count]) => ({
        job,
        count,
        pct: Math.round((count / maxJob) * 100),
      })),
    };
  }, [users]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. 등급 구성 도넛 */}
      <div className="p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
          <PieChart className="w-4 h-4 text-emerald-600" />
          <span>회원 등급별 구성비</span>
        </h3>
        <div className="flex items-center gap-3">
          <MultiDonutChart
            segments={[
              { label: 'VIP', value: stats.roleCounts.vip, color: '#4A85F6' },
              { label: '정회원', value: stats.roleCounts.regular, color: '#10B981' },
              { label: '준회원', value: stats.roleCounts.guest, color: '#F59E0B' },
              { label: '관리자', value: stats.roleCounts.admin, color: '#111827' },
            ]}
            size={92}
            strokeWidth={11}
            centerTitle={`${stats.total}명`}
            centerSub="총원"
          />
          <div className="flex-1 space-y-1.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-gray-600">VIP 회원</span>
              <strong className="text-carrot">{stats.roleCounts.vip}명</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">정회원</span>
              <strong className="text-emerald-600">{stats.roleCounts.regular}명</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">준회원/대기</span>
              <strong className="text-amber-600">{stats.roleCounts.guest}명</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">관리자</span>
              <strong className="text-gray-900">{stats.roleCounts.admin}명</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 연령대별 회원 분포 차트 */}
      <div className="p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-carrot" />
          <span>연령대별 회원 분포</span>
        </h3>
        <div className="flex items-end justify-between gap-2 h-24 pt-3">
          {stats.ageList.map((a) => (
            <div key={a.label} className="flex-1 flex flex-col items-center gap-1">
              <span className="text-[10px] font-bold text-gray-700">{a.count}</span>
              <div className="w-full h-14 bg-gray-100 rounded-t-lg flex items-end overflow-hidden">
                <div
                  className="w-full bg-gradient-to-t from-carrot to-blue-400 rounded-t-lg transition-all duration-500"
                  style={{ height: `${Math.max(a.count > 0 ? 15 : 4, a.pct)}%` }}
                />
              </div>
              <span className="text-[9px] text-gray-500 font-medium whitespace-nowrap">
                {a.label.replace(' 이하', '')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. 월별 신규 가입 추이 */}
      <div className="p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-indigo-600" />
          <span>월별 신규 가입 추이</span>
        </h3>
        {stats.months.length === 0 ? (
          <p className="text-xs text-gray-400 py-6 text-center">가입일 데이터 집계 중</p>
        ) : (
          <div className="flex items-end justify-between gap-2 h-24 pt-3">
            {stats.months.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[10px] font-bold text-indigo-700">{m.count}</span>
                <div className="w-full h-14 bg-indigo-50 rounded-t-lg flex items-end overflow-hidden">
                  <div
                    className="w-full bg-indigo-500 rounded-t-lg transition-all duration-500"
                    style={{ height: `${Math.max(15, m.pct)}%` }}
                  />
                </div>
                <span className="text-[9px] text-gray-500 font-mono">{m.month}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. 주요 직업군 분포 TOP 5 */}
      <div className="p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-2.5">
        <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
          <Award className="w-4 h-4 text-amber-500" />
          <span>주요 직업 · 분야 TOP 5</span>
        </h3>
        <div className="space-y-2">
          {stats.topJobs.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">직업 정보 없음</p>
          ) : (
            stats.topJobs.map((item) => (
              <div key={item.job} className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-gray-700 truncate">{item.job}</span>
                  <span className="font-bold text-gray-900 shrink-0">{item.count}명</span>
                </div>
                <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(12, item.pct)}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 4. 상세 뷰 상단: 구글 시트 실시간 모니터링 분석 패널
// ==========================================
export function MonitoringAnalyticsPanel({ logs }: { logs: MemberLoginLog[] }) {
  const analytics = useMemo(() => {
    const loginCount = logs.length;
    let roomEntries = 0;
    let downloads = 0;

    // 24시간(2시간 단위 12슬롯) 히스토그램
    const hourBuckets = Array.from({ length: 12 }, (_, idx) => ({
      label: `${String(idx * 2).padStart(2, '0')}시`,
      count: 0,
    }));

    // 회원별 활동 점수 (로그인 1 + 입장 1 + 다운로드 1)
    const userActivity: Record<string, { logins: number; rooms: number; downloads: number; total: number }> = {};
    // 인기 입장 강의 & 다운로드 자료
    const contentCounts: Record<string, { title: string; type: '강의' | '자료'; count: number }> = {};

    logs.forEach((log) => {
      const uName = (log.userName || '익명').trim();
      const rCnt = countLogItems(log.roomStatus);
      const dCnt = countLogItems(log.downloadStatus);
      roomEntries += rCnt;
      downloads += dCnt;

      if (!userActivity[uName]) {
        userActivity[uName] = { logins: 0, rooms: 0, downloads: 0, total: 0 };
      }
      userActivity[uName].logins += 1;
      userActivity[uName].rooms += rCnt;
      userActivity[uName].downloads += dCnt;
      userActivity[uName].total += 1 + rCnt + dCnt;

      const timeMatch = (log.loginAt || '').match(/(\d{1,2}):\d{2}/);
      if (timeMatch) {
        const h = parseInt(timeMatch[1], 10);
        if (h >= 0 && h < 24) {
          hourBuckets[Math.floor(h / 2)].count += 1;
        }
      }

      extractBracketTitles(log.roomStatus).forEach((title) => {
        const key = `room:${title}`;
        if (!contentCounts[key]) contentCounts[key] = { title, type: '강의', count: 0 };
        contentCounts[key].count += 1;
      });
      extractBracketTitles(log.downloadStatus).forEach((title) => {
        const key = `dl:${title}`;
        if (!contentCounts[key]) contentCounts[key] = { title, type: '자료', count: 0 };
        contentCounts[key].count += 1;
      });
    });

    const maxHour = Math.max(1, ...hourBuckets.map((b) => b.count));
    const topUsers = Object.entries(userActivity)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 5);
    const maxUserScore = Math.max(1, ...topUsers.map(([, v]) => v.total));

    const topContents = Object.values(contentCounts)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      loginCount,
      roomEntries,
      downloads,
      totalEvents: loginCount + roomEntries + downloads,
      hourBuckets: hourBuckets.map((b) => ({
        ...b,
        pct: Math.round((b.count / maxHour) * 100),
      })),
      topUsers: topUsers.map(([name, val]) => ({
        name,
        ...val,
        pct: Math.round((val.total / maxUserScore) * 100),
      })),
      topContents,
    };
  }, [logs]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 1. 활동 유형 구성비 도넛 */}
      <div className="lg:col-span-3 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
          <PieChart className="w-4 h-4 text-indigo-600" />
          <span>시트 기록 유형 비율</span>
        </h3>
        <div className="flex items-center gap-3">
          <MultiDonutChart
            segments={[
              { label: '로그인', value: analytics.loginCount, color: '#3B82F6' },
              { label: '강의실 입장', value: analytics.roomEntries, color: '#8B5CF6' },
              { label: '다운로드', value: analytics.downloads, color: '#10B981' },
            ]}
            size={92}
            strokeWidth={11}
            centerTitle={`${analytics.totalEvents}`}
            centerSub="총 이벤트"
          />
          <div className="flex-1 space-y-1.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-gray-600">접속 로그인</span>
              <strong className="text-blue-600">{analytics.loginCount}건</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">강의실 입장</span>
              <strong className="text-purple-600">{analytics.roomEntries}건</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">자료 다운로드</span>
              <strong className="text-emerald-600">{analytics.downloads}건</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 24시간 접속 히스토그램 */}
      <div className="lg:col-span-5 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-blue-600" />
            <span>시간대별 실시간 접속 분포 (00시~24시)</span>
          </h3>
          <span className="text-[10px] text-gray-400">2시간 단위 집계</span>
        </div>
        <div className="grid grid-cols-12 gap-1.5 items-end h-24 pt-2">
          {analytics.hourBuckets.map((b) => (
            <div key={b.label} className="flex flex-col items-center gap-1">
              <span className="text-[9px] font-bold text-gray-600">
                {b.count > 0 ? b.count : ''}
              </span>
              <div className="w-full h-14 bg-gray-100 rounded-t-md flex items-end overflow-hidden">
                <div
                  className={`w-full rounded-t-md transition-all duration-500 ${
                    b.pct >= 80 && b.count > 0 ? 'bg-indigo-600' : 'bg-blue-400'
                  }`}
                  style={{ height: `${Math.max(b.count > 0 ? 16 : 4, b.pct)}%` }}
                />
              </div>
              <span className="text-[8px] text-gray-400 font-mono">
                {b.label.replace('시', '')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. 최다 활동 회원 & 인기 콘텐츠 */}
      <div className="lg:col-span-4 p-5 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span>최다 활동 회원 TOP 5</span>
          </h3>
          <span className="text-[10px] text-gray-400">접속+입장+다운로드</span>
        </div>
        <div className="space-y-1.5">
          {analytics.topUsers.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">집계된 활동 내역이 없습니다.</p>
          ) : (
            analytics.topUsers.map((u, idx) => (
              <div key={u.name} className="flex items-center gap-2 text-[11px]">
                <span className="w-4 text-[10px] font-black text-indigo-500">{idx + 1}</span>
                <span className="w-16 font-bold text-gray-800 truncate">{u.name}</span>
                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(12, u.pct)}%` }}
                  />
                </div>
                <span className="text-[10px] text-gray-500 shrink-0">
                  <strong className="text-gray-900">{u.total}</strong>회
                </span>
              </div>
            ))
          )}
        </div>

        {analytics.topContents.length > 0 && (
          <div className="pt-2 border-t border-gray-100 flex flex-wrap gap-1.5">
            {analytics.topContents.slice(0, 3).map((item) => (
              <span
                key={`${item.type}-${item.title}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-50 border border-gray-200 text-[10px] text-gray-700 max-w-full"
              >
                {item.type === '강의' ? (
                  <Video className="w-2.5 h-2.5 text-carrot shrink-0" />
                ) : (
                  <Download className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                )}
                <span className="truncate max-w-[130px] font-medium">{item.title}</span>
                <strong className="text-gray-900 shrink-0">{item.count}</strong>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
