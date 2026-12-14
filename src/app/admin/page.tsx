'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  MemberUser,
  Lecture,
  MemberLoginLog,
  LectureReview,
  Comment,
  DrJQuestion,
  ChatMessage,
} from '@/types';
import { getCurrentUser } from '@/lib/auth';
import { initialUsers, initialLectures } from '@/lib/mockData';
import { MemberManager } from '@/components/admin/MemberManager';
import { LectureUploader } from '@/components/admin/LectureUploader';
import { LectureCard } from '@/components/lecture/LectureCard';
import { AttendanceSheet } from '@/components/attendance/AttendanceSheet';
import { LoginStatusManager } from '@/components/admin/LoginStatusManager';
import { GoogleSheetConnector } from '@/components/admin/GoogleSheetConnector';
import { EducationGrantAnalytics } from '@/components/admin/EducationGrantAnalytics';
import {
  AdminOverviewGrid,
  AttendanceAnalyticsPanel,
  MemberAnalyticsPanel,
  AdminRoomSummary,
} from '@/components/admin/AdminDashboardVisuals';
import {
  ShieldAlert,
  Users,
  Video,
  CheckCircle,
  FileSpreadsheet,
  UploadCloud,
  Check,
  Loader2,
  LayoutDashboard,
  CalendarCheck2,
  Activity,
  PlugZap,
  ArrowLeft,
  RefreshCw,
  PanelLeftOpen,
  PanelLeftClose,
  ExternalLink,
  Search,
  BookOpen,
} from 'lucide-react';
import { GOOGLE_SHEET_URL } from '@/lib/constants';

type AdminViewMode =
  | 'overview'
  | 'attendance'
  | 'members'
  | 'monitoring'
  | 'uploader'
  | 'connector';

export default function AdminPage() {
  const [currentUser, setCurrentUser] = useState<MemberUser | null>(null);
  const [users, setUsers] = useState<MemberUser[]>(initialUsers);
  const [lectures, setLectures] = useState<Lecture[]>(initialLectures);
  const [rooms, setRooms] = useState<AdminRoomSummary[]>([]);
  const [loginLogs, setLoginLogs] = useState<MemberLoginLog[]>([]);
  const [reviews, setReviews] = useState<LectureReview[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [questions, setQuestions] = useState<DrJQuestion[]>([]);
  const [chats, setChats] = useState<ChatMessage[]>([]);
  const [attendanceEvents, setAttendanceEvents] = useState<
    Array<{ id: string; lectureId?: string; userName: string; timestamp: string; detail: string }>
  >([]);
  const [videoWatchEvents, setVideoWatchEvents] = useState<
    Array<{
      id: string;
      lectureId: string;
      lectureTitle: string;
      userName: string;
      durationMinutes: number;
      durationText: string;
      watchMode: string;
      timestamp: string;
    }>
  >([]);
  const [syncedAt, setSyncedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [syncingVideo, setSyncingVideo] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AdminViewMode>('overview');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [lectureSearch, setLectureSearch] = useState('');

  const loadAllDashboardData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshingAll(true);
    const localUser = getCurrentUser();
    const params = new URLSearchParams();
    if (localUser?.id) params.set('userId', localUser.id);
    if (localUser?.phoneNumber) params.set('userPhone', localUser.phoneNumber);
    if (localUser?.name) params.set('userName', localUser.name);

    try {
      const [userData, lectureData, attendanceData, activityData] = await Promise.all([
        fetch('/api/auth', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({})),
        fetch('/api/lectures', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({})),
        fetch(`/api/attendance?${params.toString()}`, { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({})),
        fetch('/api/activity', { cache: 'no-store' })
          .then((r) => r.json())
          .catch(() => ({})),
      ]);

      if (userData?.users && Array.isArray(userData.users)) setUsers(userData.users);
      if (lectureData?.lectures && Array.isArray(lectureData.lectures)) setLectures(lectureData.lectures);
      if (attendanceData?.myRooms && Array.isArray(attendanceData.myRooms)) setRooms(attendanceData.myRooms);
      if (activityData?.logs && Array.isArray(activityData.logs)) setLoginLogs(activityData.logs);
      if (activityData?.reviews && Array.isArray(activityData.reviews)) setReviews(activityData.reviews);
      if (activityData?.comments && Array.isArray(activityData.comments)) setComments(activityData.comments);
      if (activityData?.questions && Array.isArray(activityData.questions)) setQuestions(activityData.questions);
      if (activityData?.chats && Array.isArray(activityData.chats)) setChats(activityData.chats);
      if (activityData?.attendanceEvents && Array.isArray(activityData.attendanceEvents)) {
        setAttendanceEvents(activityData.attendanceEvents);
      }
      if (activityData?.videoWatchEvents && Array.isArray(activityData.videoWatchEvents)) {
        setVideoWatchEvents(activityData.videoWatchEvents);
      }
      if (activityData?.syncedAt) setSyncedAt(activityData.syncedAt);
    } catch (_) {
    } finally {
      setLoading(false);
      setRefreshingAll(false);
    }
  }, []);

  useEffect(() => {
    const user = getCurrentUser();
    if (user) setCurrentUser(user);
    loadAllDashboardData(false);
  }, [loadAllDashboardData]);

  const handleNavigateView = (view: AdminViewMode) => {
    setActiveView(view);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // 구글 스프레드시트 전체 탭(출석·회원·모니터링·강의) 자동 생성 및 일괄 동기화
  const handleSyncAllAdminSheets = async () => {
    setSyncingVideo(true);
    setSyncResult(null);
    try {
      const res = await fetch('/api/admin/sync-all-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'all' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncResult(
          `전체 시트 탭 동기화 완료! (출석그리드 ${data.counts?.attendanceGrid || 0}강 · 출석상세 ${data.counts?.attendanceDetails || 0}건 · 모니터링원장 ${data.counts?.monitoringLedger || 0}건)`
        );
      } else {
        setSyncResult(data.error || 'Apps Script 최신 코드를 구글 시트에 새 배포 후 다시 시도해 주세요.');
      }
    } catch (_) {
      setSyncResult('네트워크 오류가 발생했습니다.');
    } finally {
      setSyncingVideo(false);
      setTimeout(() => setSyncResult(null), 7000);
    }
  };

  // 비관리자 접근 제한 (모임장 본인 지정인 님 또는 admin 권한 허용)
  const isAuthorized =
    currentUser?.role === 'admin' ||
    currentUser?.name === '지정인' ||
    currentUser?.phoneNumber?.includes('82030046');

  if (!loading && !isAuthorized) {
    return (
      <div className="py-24 text-center max-w-md mx-auto space-y-4">
        <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mx-auto text-red-500">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-gray-900 font-bold text-lg">관리자 권한이 필요합니다</h2>
        <p className="text-xs text-gray-500 leading-relaxed">
          이 페이지는 모임장(Admin) 전용 관리 대시보드입니다. <br />
          상단 우측의 계정 스위처에서 <strong>[모임장]</strong> 계정을 선택하시거나 모임장 계정으로 로그인해 주세요.
        </p>
      </div>
    );
  }

  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const liveAttendanceCount = rooms.filter((r) => r.attendanceActive).length;

  // 좌측 아이콘 사이드바 메뉴 정의 (메인 3개 파트 + 보조 도구 아이콘)
  const primaryNavItems: Array<{
    id: AdminViewMode;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
    badgeColor?: string;
  }> = [
    {
      id: 'overview',
      label: '대시보드 홈 (3대 현황 요약)',
      shortLabel: '홈',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'attendance',
      label: '강의별 출석현황 그리드',
      shortLabel: '출석',
      icon: <CalendarCheck2 className="w-5 h-5" />,
      badge: liveAttendanceCount > 0 ? liveAttendanceCount : undefined,
      badgeColor: 'bg-carrot text-white',
    },
    {
      id: 'members',
      label: '회원 승인 및 등급 관리',
      shortLabel: '회원',
      icon: <Users className="w-5 h-5" />,
      badge: pendingCount > 0 ? pendingCount : undefined,
      badgeColor: 'bg-amber-500 text-white',
    },
    {
      id: 'monitoring',
      label: '구글 시트 실시간 모니터링',
      shortLabel: '모니터',
      icon: <Activity className="w-5 h-5" />,
    },
  ];

  const toolNavItems: Array<{
    id: AdminViewMode;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'uploader',
      label: '새 강의 및 교육자료 등록',
      shortLabel: '강의등록',
      icon: <Video className="w-5 h-5" />,
    },
    {
      id: 'connector',
      label: '구글 스프레드시트 1분 자동 연동',
      shortLabel: '시트연동',
      icon: <PlugZap className="w-5 h-5" />,
    },
  ];

  const viewMeta: Record<
    Exclude<AdminViewMode, 'overview'>,
    { badge: string; title: string; subtitle: string }
  > = {
    attendance: {
      badge: 'PART 01 · 상세 페이지',
      title: '강의별 출석현황 그리드 & 실시간 출석부',
      subtitle: '카테고리 및 강의별 출석률을 시각화로 분석하고, 강의별 출석 세션과 명부를 실시간 제어합니다.',
    },
    members: {
      badge: 'PART 02 · 상세 페이지',
      title: '회원 승인 및 등급 관리',
      subtitle: '등급·연령대·가입 추이 시각화와 함께 신규 회원 승인, 반려 사유 메일 발송, 권한 변경을 관리합니다.',
    },
    monitoring: {
      badge: 'PART 03 · 상세 페이지',
      title: '구글 시트 실시간 모니터링',
      subtitle: '시간대별 접속 패턴, 강의실 입장 및 자료 다운로드 통계를 시각화하고 실시간 시트 로그를 조회합니다.',
    },
    uploader: {
      badge: 'SIDEBAR TOOL · 강의 관리',
      title: '강의 및 교육 자료 업로드 등록',
      subtitle: '구글 드라이브 강의 영상 링크와 첨부 교육자료를 등록하고 등급별 열람 권한을 설정합니다.',
    },
    connector: {
      badge: 'SIDEBAR TOOL · DB 자동화',
      title: '구글 스프레드시트 1분 자동 연동 설정',
      subtitle: 'Google Apps Script 웹 앱 연동을 통해 회원 가입·출석·접속 로그를 시트와 실시간 연결합니다.',
    },
  };

  return (
    <div className="flex flex-col md:flex-row gap-6 items-start py-2">
      {/* ======================================================== */}
      {/* 좌측 아이콘 사이드바 (데스크톱: 고정 세로 아이콘 독 / 모바일: 상단 아이콘 바) */}
      {/* ======================================================== */}
      <aside
        className={`w-full ${
          sidebarExpanded ? 'md:w-56' : 'md:w-[76px]'
        } shrink-0 md:sticky md:top-20 z-30 transition-all duration-200`}
      >
        <div className="rounded-3xl border border-gray-200 bg-white p-2.5 shadow-sm flex md:flex-col items-center md:items-stretch justify-between gap-1.5 overflow-x-auto md:overflow-visible">
          {/* 메인 네비게이션 아이콘 그룹 */}
          <div className="flex md:flex-col items-center md:items-stretch gap-1.5">
            {primaryNavItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <div key={item.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => handleNavigateView(item.id)}
                    title={item.label}
                    className={`w-full flex ${
                      sidebarExpanded
                        ? 'flex-row items-center justify-start gap-3 px-3 py-2.5'
                        : 'flex-col items-center justify-center py-2 px-2'
                    } rounded-2xl transition-all relative ${
                      isActive
                        ? 'bg-gray-950 text-white shadow-sm'
                        : 'text-gray-500 hover:bg-gray-100 hover:text-gray-950'
                    }`}
                  >
                    <div className="relative shrink-0">
                      {item.icon}
                      {item.badge !== undefined && (
                        <span
                          className={`absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center ${item.badgeColor}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    {sidebarExpanded ? (
                      <span className="text-xs font-bold truncate">{item.label}</span>
                    ) : (
                      <span
                        className={`text-[10px] font-bold mt-1 leading-none whitespace-nowrap ${
                          isActive ? 'text-white' : 'text-gray-500'
                        }`}
                      >
                        {item.shortLabel}
                      </span>
                    )}
                  </button>

                  {/* 축소 모드 호버 툴팁 (데스크톱) */}
                  {!sidebarExpanded && (
                    <div className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-xl bg-gray-900 text-white text-[11px] font-bold whitespace-nowrap shadow-lg z-50">
                      {item.label}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 구분선 */}
          <div className="h-7 w-px md:h-px md:w-full bg-gray-200 my-0.5 shrink-0" />

          {/* 보조 도구 아이콘 그룹: 강의 등록 / 구글 시트 1분 자동 연동 / 동영상 시트 동기화 / 시트 열기 */}
          <div className="flex md:flex-col items-center md:items-stretch gap-1.5">
            {toolNavItems.map((tool) => {
              const isActive = activeView === tool.id;
              return (
                <div key={tool.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => handleNavigateView(tool.id)}
                    title={tool.label}
                    className={`w-full flex ${
                      sidebarExpanded
                        ? 'flex-row items-center justify-start gap-3 px-3 py-2.5'
                        : 'flex-col items-center justify-center py-2 px-2'
                    } rounded-2xl transition-all ${
                      isActive
                        ? 'bg-carrot text-white shadow-sm'
                        : 'text-gray-500 hover:bg-blue-50 hover:text-carrot'
                    }`}
                  >
                    <div className="shrink-0">{tool.icon}</div>
                    {sidebarExpanded ? (
                      <span className="text-xs font-bold truncate">{tool.label}</span>
                    ) : (
                      <span
                        className={`text-[10px] font-bold mt-1 leading-none whitespace-nowrap ${
                          isActive ? 'text-white' : 'text-gray-500 group-hover:text-carrot'
                        }`}
                      >
                        {tool.shortLabel}
                      </span>
                    )}
                  </button>

                  {!sidebarExpanded && (
                    <div className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-xl bg-gray-900 text-white text-[11px] font-bold whitespace-nowrap shadow-lg z-50">
                      {tool.label}
                    </div>
                  )}
                </div>
              );
            })}

            {/* 구글 시트 전체 탭 자동 생성 & 동기화 버튼 */}
            <div className="relative group">
              <button
                type="button"
                onClick={handleSyncAllAdminSheets}
                disabled={syncingVideo}
                title="전체 시트 동기화 (출석·회원·모니터링·강의 모든 탭 자동 생성 및 저장)"
                className={`w-full flex ${
                  sidebarExpanded
                    ? 'flex-row items-center justify-start gap-3 px-3 py-2.5'
                    : 'flex-col items-center justify-center py-2 px-2'
                } rounded-2xl text-gray-500 hover:bg-emerald-50 hover:text-emerald-700 transition-all disabled:opacity-50`}
              >
                {syncingVideo ? (
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-600 shrink-0" />
                ) : (
                  <UploadCloud className="w-5 h-5 shrink-0" />
                )}
                {sidebarExpanded ? (
                  <span className="text-xs font-bold truncate">전체 시트 탭 동기화</span>
                ) : (
                  <span className="text-[10px] font-bold mt-1 leading-none whitespace-nowrap">
                    시트동기화
                  </span>
                )}
              </button>

              {!sidebarExpanded && (
                <div className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-xl bg-gray-900 text-white text-[11px] font-bold whitespace-nowrap shadow-lg z-50">
                  전체 시트 탭 자동 생성 &amp; 동기화
                </div>
              )}
            </div>

            {/* 구글 스프레드시트 원본 바로가기 아이콘 */}
            <div className="relative group">
              <a
                href={GOOGLE_SHEET_URL}
                target="_blank"
                rel="noopener noreferrer"
                title="구글 스프레드시트 원본 열기"
                className={`w-full flex ${
                  sidebarExpanded
                    ? 'flex-row items-center justify-start gap-3 px-3 py-2.5'
                    : 'flex-col items-center justify-center py-2 px-2'
                } rounded-2xl text-emerald-700 hover:bg-emerald-50 transition-all`}
              >
                <FileSpreadsheet className="w-5 h-5 shrink-0 text-emerald-600" />
                {sidebarExpanded ? (
                  <span className="text-xs font-bold truncate flex items-center gap-1">
                    구글 시트 바로가기
                    <ExternalLink className="w-3 h-3" />
                  </span>
                ) : (
                  <span className="text-[10px] font-bold mt-1 leading-none whitespace-nowrap">
                    시트열기
                  </span>
                )}
              </a>

              {!sidebarExpanded && (
                <div className="hidden md:block pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-xl bg-gray-900 text-white text-[11px] font-bold whitespace-nowrap shadow-lg z-50">
                  구글 스프레드시트 열기 ↗
                </div>
              )}
            </div>
          </div>

          {/* 데스크톱 전용: 사이드바 라벨 펼치기/접기 토글 아이콘 */}
          <div className="hidden md:block pt-1 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setSidebarExpanded((prev) => !prev)}
              title={sidebarExpanded ? '아이콘만 보기' : '사이드바 메뉴명 펼치기'}
              className="w-full py-2 px-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-2 text-xs font-semibold transition"
            >
              {sidebarExpanded ? (
                <>
                  <PanelLeftClose className="w-4 h-4" />
                  <span>아이콘 바 접기</span>
                </>
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* 우측 메인 콘텐츠 영역 */}
      {/* ======================================================== */}
      <div className="flex-1 min-w-0 w-full space-y-6">
        {/* 관리자 헤더 (Dr. J's 로 변경) */}
        {activeView === 'overview' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-200 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-carrot text-white">
                  ADMIN CONTROL
                </span>
                <h1 className="text-2xl font-bold text-gray-950 tracking-tight">
                  Dr. J&apos;s 관리자 센터
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                핵심 3대 운영 지표를 한눈에 확인하고, 각 카드를 클릭해 상세 관리 페이지로 이동하세요.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>시트 DB 실시간 연동 활성</span>
              </span>
              <button
                type="button"
                onClick={() => loadAllDashboardData(true)}
                disabled={refreshingAll}
                className="p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 transition shadow-sm disabled:opacity-50"
                title="전체 시각화 데이터 새로고침"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingAll ? 'animate-spin text-carrot' : ''}`} />
              </button>
            </div>
          </div>
        ) : (
          /* 상세 페이지 전용 상단 네비게이션 헤더 */
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleNavigateView('overview')}
                  className="px-3 py-1.5 rounded-xl bg-gray-950 hover:bg-gray-800 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-sm"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>메인 3대 현황으로 돌아가기</span>
                </button>
                <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-carrot text-[11px] font-extrabold">
                  {viewMeta[activeView].badge}
                </span>
              </div>
              <h1 className="text-xl font-extrabold text-gray-950 pt-1">
                {viewMeta[activeView].title}
              </h1>
              <p className="text-xs text-gray-500">{viewMeta[activeView].subtitle}</p>
            </div>

            <button
              type="button"
              onClick={() => loadAllDashboardData(true)}
              disabled={refreshingAll}
              className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 flex items-center gap-1.5 self-start sm:self-center shrink-0 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin text-carrot' : ''}`} />
              <span>데이터 동기화</span>
            </button>
          </div>
        )}

        {/* 동기화 알림 메시지 */}
        {syncResult && (
          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center gap-2 transition animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{syncResult}</span>
          </div>
        )}

        {/* 요약 통계 카드: 첫 화면 진입 시 오직 메인 3개 파트 수치 시각화만 표시 */}
        {activeView === 'overview' && (
          <div className="animate-fadeIn">
            <AdminOverviewGrid
              users={users}
              lectures={lectures}
              rooms={rooms}
              loginLogs={loginLogs}
              extraMonitoring={{
                reviewCount: reviews.length,
                questionCount: questions.length,
                commentCount: comments.length,
                attendanceCount: attendanceEvents.length,
              }}
              loading={loading}
              onSelectPart={(part) => handleNavigateView(part)}
            />
          </div>
        )}

        {/* [상세 페이지 1]: 실시간 강의 출석부 컴포넌트 + 출석 다차원 시각화 */}
        {activeView === 'attendance' && (
          <div className="space-y-6 animate-fadeIn">
            <AttendanceAnalyticsPanel
              rooms={rooms}
              lectures={lectures}
              totalMembers={users.length}
            />
            <AttendanceSheet currentUser={currentUser} />
          </div>
        )}

        {/* [상세 페이지 2]: 회원 승인 및 등급 관리 테이블 + 회원 다차원 시각화 */}
        {activeView === 'members' && (
          <div className="space-y-6 animate-fadeIn">
            <MemberAnalyticsPanel users={users} />
            <MemberManager initialUsers={users} onUsersChange={setUsers} />
          </div>
        )}

        {/* [상세 페이지 3]: 구글 시트 [회원 로그인 현황] 실시간 모니터링 테이블 + 활동 시각화 */}
        {activeView === 'monitoring' && (
          <div className="space-y-6 animate-fadeIn">
            <EducationGrantAnalytics
              users={users}
              lectures={lectures}
              rooms={rooms}
              logs={loginLogs}
              reviews={reviews}
              comments={comments}
              questions={questions}
              chats={chats}
              attendanceEvents={attendanceEvents}
              videoWatchEvents={videoWatchEvents}
              syncedAt={syncedAt}
            />
            <LoginStatusManager
              initialLogs={loginLogs}
              users={users}
              lectures={lectures}
              rooms={rooms}
              reviews={reviews}
              comments={comments}
              questions={questions}
              attendanceEvents={attendanceEvents}
              videoWatchEvents={videoWatchEvents}
              onLogsChange={setLoginLogs}
              onBundleChange={(b) => {
                if (b.reviews) setReviews(b.reviews);
                if (b.comments) setComments(b.comments);
                if (b.questions) setQuestions(b.questions);
                if (b.chats) setChats(b.chats);
                if (b.attendanceEvents) setAttendanceEvents(b.attendanceEvents);
                if (b.videoWatchEvents) setVideoWatchEvents(b.videoWatchEvents);
                if (b.syncedAt) setSyncedAt(b.syncedAt);
              }}
            />
          </div>
        )}

        {/* [사이드바 도구 1]: 강의 업로드 및 기존 강의실 수정·삭제 관리 */}
        {activeView === 'uploader' && (
          <div className="space-y-6 animate-fadeIn">
            <LectureUploader
              defaultOpen={true}
              onSuccess={(newLec) => setLectures((prev) => [newLec, ...prev])}
            />

            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-gray-950 flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-carrot" />
                    <span>등록된 강의실 수정 · 삭제 관리 ({lectures.length}개)</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    각 강의 카드 우측 상단의 수정(연필) 또는 삭제(휴지통) 아이콘을 눌러 강의 내용, 영상, 자료, 정원을 바로 변경할 수 있습니다.
                  </p>
                </div>

                <div className="relative min-w-[220px]">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={lectureSearch}
                    onChange={(e) => setLectureSearch(e.target.value)}
                    placeholder="강의명 또는 카테고리 검색..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-carrot"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {lectures
                  .filter((lec) => {
                    const q = lectureSearch.toLowerCase().trim();
                    if (!q) return true;
                    return (
                      lec.title.toLowerCase().includes(q) ||
                      lec.category.toLowerCase().includes(q) ||
                      lec.description.toLowerCase().includes(q)
                    );
                  })
                  .map((lecture) => (
                    <LectureCard
                      key={lecture.id}
                      lecture={lecture}
                      userRole={currentUser?.role}
                      isAdminOverride={isAuthorized}
                      onUpdated={(updated) =>
                        setLectures((prev) =>
                          prev.map((l) => (l.id === updated.id ? updated : l))
                        )
                      }
                      onDeleted={(id) =>
                        setLectures((prev) => prev.filter((l) => l.id !== id))
                      }
                    />
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* [사이드바 도구 2]: 구글 스프레드시트 연동 및 Apps Script 관리자 도구 */}
        {activeView === 'connector' && (
          <div className="space-y-6 animate-fadeIn">
            <GoogleSheetConnector />
          </div>
        )}
      </div>
    </div>
  );
}
