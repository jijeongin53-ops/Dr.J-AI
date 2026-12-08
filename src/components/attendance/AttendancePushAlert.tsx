'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { MemberUser, CustomPushMessage, ROLE_LABELS } from '@/types';
import {
  Bell,
  CheckCircle2,
  UserCheck,
  X,
  Loader2,
  DoorOpen,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Megaphone,
} from 'lucide-react';

export function AttendancePushAlert() {
  const [currentUser, setCurrentUser] = useState<MemberUser | null>(null);
  const [pushes, setPushes] = useState<CustomPushMessage[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [checkedMap, setCheckedMap] = useState<Record<string, string>>({});
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [minimized, setMinimized] = useState(false);
  const [loading, setLoading] = useState(false);

  // 현재 사용자 로그인 상태 감지
  useEffect(() => {
    const syncUser = () => {
      setCurrentUser(getCurrentUser());
    };
    syncUser();

    window.addEventListener('storage', syncUser);
    window.addEventListener('authChange', syncUser);
    return () => {
      window.removeEventListener('storage', syncUser);
      window.removeEventListener('authChange', syncUser);
    };
  }, []);

  // 주기적으로 활성 출석 세션 체크 (3초 간격 -> 20초 간격 완화 및 백그라운드 탭 일시정지)
  useEffect(() => {
    if (!currentUser) {
      setPushes([]);
      return;
    }

    const checkActivePushes = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const params = new URLSearchParams();
        if (currentUser.id) params.set('userId', currentUser.id);
        if (currentUser.name) params.set('userName', currentUser.name);
        if (currentUser.phoneNumber) params.set('userPhone', currentUser.phoneNumber);
        if (currentUser.role) params.set('userRole', currentUser.role);

        const res = await fetch(`/api/push?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();

        if (res.ok && Array.isArray(data.pushes)) {
          const incoming: CustomPushMessage[] = data.pushes;

          // 해당 세션에 이미 출석했는지 로컬 캐시 확인
          const nextChecked: Record<string, string> = {};
          incoming.forEach((p) => {
            const sKey = p.attendanceSessionId || p.id;
            const cacheKey = `att_checked_${sKey}_${currentUser.phoneNumber}`;
            const savedTime = localStorage.getItem(cacheKey);
            if (savedTime) {
              nextChecked[p.id] = savedTime === 'true' ? '완료됨' : savedTime;
            }
          });
          setCheckedMap((prev) => ({ ...prev, ...nextChecked }));

          setPushes((prev) => {
            // 새로운 세션이 시작되면 알림 재활성화
            const prevIds = new Set(prev.map((x) => x.id));
            const hasBrandNew = incoming.some((x) => !prevIds.has(x.id));
            if (hasBrandNew) {
              setMinimized(false);
              setCurrentIndex(0);
            }
            return incoming;
          });
        }
      } catch (_) {}
    };

    checkActivePushes();
    const interval = setInterval(checkActivePushes, 12000);
    const handleVisibilityChange = () => {
      if (!document.hidden) checkActivePushes();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.id, currentUser?.name, currentUser?.phoneNumber, currentUser?.role]);

  const visiblePushes = pushes.filter((p) => !dismissedIds[p.id]);
  const safeIndex =
    visiblePushes.length > 0 ? Math.min(currentIndex, visiblePushes.length - 1) : 0;
  const activePush = visiblePushes[safeIndex] || null;

  // 회원이 직접 출석 체크하기 클릭
  const handleCheckIn = async (pushItem: CustomPushMessage) => {
    if (!currentUser) return;

    setLoading(true);
    try {
      const targetSessionId = pushItem.attendanceSessionId || pushItem.id;
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'checkIn',
          sessionId: targetSessionId,
          user: currentUser,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        const time = new Date().toLocaleTimeString('ko-KR');
        setCheckedMap((prev) => ({ ...prev, [pushItem.id]: time }));
        const cacheKey = `att_checked_${targetSessionId}_${currentUser.phoneNumber}`;
        localStorage.setItem(cacheKey, time);
      } else {
        alert(data.error || '출석 체크 처리 중 오류가 발생했습니다.');
      }
    } catch (_) {
      alert('네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 활성 세션이 없거나 닫았을 때
  if (!currentUser || visiblePushes.length === 0 || !activePush) return null;

  const isCheckedIn = !!checkedMap[activePush.id];
  const checkInTime = checkedMap[activePush.id];
  const showAttendanceBtn =
    activePush.includeAttendanceCheck ?? activePush.kind === 'attendance';

  // 강의실 초대 링크 및 별도 첨부 URL 구분
  const roomInvitePath = activePush.inviteLectureId
    ? `/lectures/${activePush.inviteLectureId}`
    : null;
  const customUrl =
    activePush.linkUrl && activePush.linkUrl !== roomInvitePath ? activePush.linkUrl : null;
  const isExternalCustomUrl = customUrl ? /^https?:\/\//i.test(customUrl) : false;

  const targetScopeLabel =
    activePush.targetType === 'members'
      ? `${currentUser.name}님 맞춤 알림`
      : activePush.targetType === 'roles'
      ? `${ROLE_LABELS[currentUser.role]?.name || '등급'} 전용`
      : '전체 회원 알림';

  return (
    <>
      {/* 화면 상단 고정 실시간 푸시 팝업 배너 */}
      {!minimized && (
        <aside
          aria-label="실시간 강의 출석 및 모임장 푸시 알림"
          className="fixed top-20 inset-x-4 sm:right-6 sm:left-auto sm:w-[430px] z-50 animate-fadeIn"
        >
          <div
            className={`bg-white border-2 rounded-2xl shadow-2xl p-5 text-gray-900 relative overflow-hidden backdrop-blur-xl ${
              activePush.kind === 'room_invite'
                ? 'border-purple-500'
                : activePush.kind === 'custom_notice'
                ? 'border-emerald-500'
                : 'border-carrot'
            }`}
          >
            {/* 상단 장식 바 */}
            <div
              className={`absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${
                activePush.kind === 'room_invite'
                  ? 'from-purple-600 via-indigo-500 to-carrot'
                  : activePush.kind === 'custom_notice'
                  ? 'from-emerald-500 via-teal-400 to-blue-500'
                  : 'from-carrot via-blue-400 to-black'
              }`}
            />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 animate-pulse ${
                    activePush.kind === 'room_invite'
                      ? 'bg-purple-50 border-purple-200 text-purple-600'
                      : activePush.kind === 'custom_notice'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                      : 'bg-blue-100 border-blue-200 text-carrot'
                  }`}
                >
                  {activePush.kind === 'room_invite' ? (
                    <DoorOpen className="w-5 h-5" />
                  ) : activePush.kind === 'custom_notice' ? (
                    <Megaphone className="w-5 h-5" />
                  ) : (
                    <Bell className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold text-white ${
                        activePush.kind === 'room_invite'
                          ? 'bg-purple-600'
                          : activePush.kind === 'custom_notice'
                          ? 'bg-emerald-600'
                          : 'bg-carrot'
                      }`}
                    >
                      {activePush.kind === 'room_invite'
                        ? '🏫 강의실 초대장'
                        : activePush.kind === 'custom_notice'
                        ? '📢 모임장 알림'
                        : 'LIVE 출석 요청'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-bold">
                      {targetScopeLabel}
                    </span>
                  </div>
                  <h4 className="text-sm font-extrabold text-gray-950 mt-1.5 leading-snug break-words">
                    {activePush.title}
                  </h4>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {visiblePushes.length > 1 && (
                  <div className="flex items-center gap-0.5 mr-1 text-[11px] font-bold text-gray-500">
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((i) => (i - 1 + visiblePushes.length) % visiblePushes.length)
                      }
                      className="p-1 rounded hover:bg-gray-100"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span>
                      {safeIndex + 1}/{visiblePushes.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((i) => (i + 1) % visiblePushes.length)}
                      className="p-1 rounded hover:bg-gray-100"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  aria-label="푸시 알림 최소화"
                  onClick={() => setMinimized(true)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
                  title="최소화"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-2.5">
              {/* 관리자가 직접 작성한 본문 메시지 표시 */}
              {activePush.message ? (
                <p className="text-gray-700 text-xs leading-relaxed whitespace-pre-wrap bg-slate-50 border border-gray-100 rounded-xl p-3">
                  {activePush.message}
                </p>
              ) : (
                showAttendanceBtn &&
                !isCheckedIn && (
                  <p className="text-gray-600 text-[11px] leading-relaxed">
                    모임장이 실시간 출석 체크를 시작했습니다. 아래 버튼을 눌러 직접 출석을 완료해 주세요.
                  </p>
                )
              )}

              {/* 1) 강의실 초대 입장 버튼 */}
              {roomInvitePath && (
                <Link
                  href={roomInvitePath}
                  onClick={() => setMinimized(true)}
                  className="w-full py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs transition shadow-md flex items-center justify-center gap-2"
                >
                  <DoorOpen className="w-4 h-4" />
                  <span>
                    {activePush.linkLabel && !customUrl
                      ? activePush.linkLabel
                      : activePush.inviteLectureTitle
                      ? `🚀 [${activePush.inviteLectureTitle}] 강의실 입장하기`
                      : '🚀 초대된 강의실 지금 입장하기'}
                  </span>
                </Link>
              )}

              {/* 2) 외부 또는 내부 첨부 URL 이동 버튼 */}
              {customUrl &&
                (isExternalCustomUrl ? (
                  <a
                    href={customUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs transition shadow-md flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{activePush.linkLabel || '첨부 링크 열기'}</span>
                  </a>
                ) : (
                  <Link
                    href={customUrl}
                    onClick={() => setMinimized(true)}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs transition shadow-md flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{activePush.linkLabel || '페이지 바로가기'}</span>
                  </Link>
                ))}

              {/* 3) 출석 체크 버튼 (포함된 경우) */}
              {showAttendanceBtn &&
                (isCheckedIn ? (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2.5 font-bold">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-xs">🎉 {currentUser.name} 회원님 출석 완료!</p>
                      <p className="text-[11px] text-emerald-600 font-normal">
                        출석이 정상 기록되었습니다. ({checkInTime || '방금 전'})
                      </p>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCheckIn(activePush)}
                    disabled={loading}
                    className="w-full py-2.5 px-4 bg-carrot hover:bg-blue-600 text-white font-bold rounded-xl text-xs transition shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>출석 처리 중...</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-4 h-4" />
                        <span>✋ {currentUser.name} 본인 출석 체크하기</span>
                      </>
                    )}
                  </button>
                ))}

              {/* 확인 완료(이 알림 숨기기) 보조 링크 */}
              <div className="flex items-center justify-between pt-0.5 text-[10px] text-gray-400">
                <span>{activePush.senderName || 'Dr. J 모임장'} 발송</span>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedIds((prev) => ({ ...prev, [activePush.id]: true }))
                  }
                  className="hover:text-gray-700 underline font-medium"
                >
                  이 알림 확인 완료 (닫기)
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* 최소화되었을 때 우측 하단 플로팅 배지 */}
      {minimized && (
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className={`fixed bottom-20 right-6 z-50 px-4 py-2.5 rounded-full text-white font-bold text-xs shadow-xl flex items-center gap-2 transition animate-bounce ${
            activePush.kind === 'room_invite'
              ? 'bg-purple-600 hover:bg-purple-700'
              : activePush.kind === 'custom_notice'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-carrot hover:bg-blue-600'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>
            {activePush.kind === 'room_invite'
              ? '강의실 초대장 열기'
              : activePush.kind === 'custom_notice'
              ? '모임장 알림 열기'
              : '출석 체크 요청 열기'}{' '}
            ({visiblePushes.length})
          </span>
        </button>
      )}
    </>
  );
}
