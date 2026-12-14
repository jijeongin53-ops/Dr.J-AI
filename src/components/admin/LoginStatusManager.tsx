'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  MemberLoginLog,
  MemberUser,
  Lecture,
  LectureReview,
  Comment,
  DrJQuestion,
  SheetMonitoringBundle,
} from '@/types';
import { AdminRoomSummary } from './AdminDashboardVisuals';
import {
  buildSubdividedRecords,
  resolveAgeDecade,
  classifyJobGroup,
  SubdividedActivityRecord,
} from './EducationGrantAnalytics';
import {
  FileSpreadsheet,
  RefreshCw,
  Search,
  ExternalLink,
  Clock,
  Video,
  Download,
  UserCheck,
  CheckCircle2,
  Star,
  MessageCircleQuestion,
  MessageSquare,
  LogIn,
  ListFilter,
  Table2,
} from 'lucide-react';
import { GOOGLE_SHEET_URL } from '@/lib/constants';

interface LoginStatusManagerProps {
  initialLogs?: MemberLoginLog[];
  users?: MemberUser[];
  lectures?: Lecture[];
  rooms?: AdminRoomSummary[];
  reviews?: LectureReview[];
  comments?: Comment[];
  questions?: DrJQuestion[];
  attendanceEvents?: Array<{
    id: string;
    lectureId?: string;
    userName: string;
    timestamp: string;
    detail: string;
  }>;
  videoWatchEvents?: Array<{
    id: string;
    lectureId: string;
    lectureTitle: string;
    userName: string;
    durationMinutes: number;
    durationText: string;
    watchMode: string;
    timestamp: string;
  }>;
  onLogsChange?: (logs: MemberLoginLog[]) => void;
  onBundleChange?: (bundle: Partial<SheetMonitoringBundle>) => void;
}

type EventFilterType =
  | 'all'
  | 'login'
  | 'room_entry'
  | 'attendance'
  | 'download'
  | 'review'
  | 'qna';

type PeriodFilterType = 'all' | 'today' | '7d' | '30d';

export function LoginStatusManager({
  initialLogs,
  users = [],
  lectures = [],
  rooms = [],
  reviews = [],
  comments = [],
  questions = [],
  attendanceEvents = [],
  videoWatchEvents = [],
  onLogsChange,
  onBundleChange,
}: LoginStatusManagerProps = {}) {
  const [logs, setLogs] = useState<MemberLoginLog[]>(initialLogs || []);
  const [localReviews, setLocalReviews] = useState<LectureReview[]>(reviews);
  const [localComments, setLocalComments] = useState<Comment[]>(comments);
  const [localQuestions, setLocalQuestions] = useState<DrJQuestion[]>(questions);
  const [localAttEvents, setLocalAttEvents] = useState(attendanceEvents);
  const [localWatchEvents, setLocalWatchEvents] = useState(videoWatchEvents);

  const [loading, setLoading] = useState(!initialLogs || initialLogs.length === 0);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'subdivided' | 'grouped'>('subdivided');
  const [eventFilter, setEventFilter] = useState<EventFilterType>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');

  useEffect(() => {
    if (initialLogs && initialLogs.length > 0) {
      setLogs(initialLogs);
      setLoading(false);
    }
  }, [initialLogs]);

  useEffect(() => {
    if (reviews.length > 0) setLocalReviews(reviews);
  }, [reviews]);

  useEffect(() => {
    if (comments.length > 0) setLocalComments(comments);
  }, [comments]);

  useEffect(() => {
    if (questions.length > 0) setLocalQuestions(questions);
  }, [questions]);

  useEffect(() => {
    if (attendanceEvents.length > 0) setLocalAttEvents(attendanceEvents);
  }, [attendanceEvents]);

  useEffect(() => {
    if (videoWatchEvents.length > 0) setLocalWatchEvents(videoWatchEvents);
  }, [videoWatchEvents]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/activity', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        if (data.logs) {
          setLogs(data.logs);
          onLogsChange?.(data.logs);
        }
        if (data.reviews) setLocalReviews(data.reviews);
        if (data.comments) setLocalComments(data.comments);
        if (data.questions) setLocalQuestions(data.questions);
        if (data.attendanceEvents) setLocalAttEvents(data.attendanceEvents);
        if (data.videoWatchEvents) setLocalWatchEvents(data.videoWatchEvents);
        onBundleChange?.(data);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  // 전체 세분화 개별 활동 레코드 생성
  const subdividedRecords = useMemo(() => {
    return buildSubdividedRecords({
      users,
      lectures,
      rooms,
      logs,
      reviews: localReviews,
      comments: localComments,
      questions: localQuestions,
      attendanceEvents: localAttEvents,
      videoWatchEvents: localWatchEvents,
    });
  }, [users, lectures, rooms, logs, localReviews, localComments, localQuestions, localAttEvents, localWatchEvents]);

  // 항목별 카운트 집계
  const filterCounts = useMemo(() => {
    return {
      all: subdividedRecords.length,
      login: subdividedRecords.filter((r) => r.eventType === 'login').length,
      room_entry: subdividedRecords.filter((r) => r.eventType === 'room_entry').length,
      attendance: subdividedRecords.filter((r) => r.eventType === 'attendance').length,
      download: subdividedRecords.filter((r) => r.eventType === 'download').length,
      review: subdividedRecords.filter((r) => r.eventType === 'review').length,
      qna: subdividedRecords.filter(
        (r) => r.eventType === 'question' || r.eventType === 'comment'
      ).length,
    };
  }, [subdividedRecords]);

  // 기간 필터 판별
  const matchesPeriod = (timestamp?: string) => {
    if (periodFilter === 'all') return true;
    const m = (timestamp || '').match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) return false;
    const targetDate = new Date(m[1] + 'T00:00:00');
    if (isNaN(targetDate.getTime())) return false;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    if (periodFilter === 'today') return m[1] === todayStr;
    const diffDays = (now.getTime() - targetDate.getTime()) / (1000 * 3600 * 24);
    if (periodFilter === '7d') return diffDays <= 7;
    if (periodFilter === '30d') return diffDays <= 30;
    return true;
  };

  // 세분화 레코드 필터링
  const filteredSubdivided = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    return subdividedRecords.filter((rec) => {
      if (eventFilter !== 'all') {
        if (eventFilter === 'qna') {
          if (rec.eventType !== 'question' && rec.eventType !== 'comment') return false;
        } else if (rec.eventType !== eventFilter) {
          return false;
        }
      }
      if (!matchesPeriod(rec.timestamp)) return false;
      if (!term) return true;
      return (
        rec.userName.toLowerCase().includes(term) ||
        rec.targetTitle.toLowerCase().includes(term) ||
        rec.lectureCategory.toLowerCase().includes(term) ||
        rec.detailText.toLowerCase().includes(term) ||
        rec.jobCategory.toLowerCase().includes(term) ||
        rec.ageGroup.toLowerCase().includes(term) ||
        rec.sourceSheet.toLowerCase().includes(term)
      );
    });
  }, [subdividedRecords, eventFilter, periodFilter, searchTerm]);

  // 기존 회원별 원본 시트 필터링
  const filteredLogs = logs.filter((log) => {
    if (!matchesPeriod(log.loginAt)) return false;
    const term = searchTerm.toLowerCase();
    return (
      log.userName.toLowerCase().includes(term) ||
      log.loginAt.toLowerCase().includes(term) ||
      log.roomStatus.toLowerCase().includes(term) ||
      log.downloadStatus.toLowerCase().includes(term)
    );
  });

  // 회원 인적 정보 빠른 매칭 맵
  const userLookup = useMemo(() => {
    const map = new Map<string, MemberUser>();
    users.forEach((u) => {
      if (u.name) map.set(u.name.trim(), u);
    });
    return map;
  }, [users]);

  const renderEventBadge = (rec: SubdividedActivityRecord) => {
    switch (rec.eventType) {
      case 'login':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold whitespace-nowrap">
            <LogIn className="w-3 h-3" />
            플랫폼 접속
          </span>
        );
      case 'room_entry':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold whitespace-nowrap">
            <Video className="w-3 h-3" />
            강의실 입장
          </span>
        );
      case 'video_watch':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200 text-[11px] font-bold whitespace-nowrap">
            <Video className="w-3 h-3 text-cyan-600" />
            영상 시청(전체)
          </span>
        );
      case 'attendance':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3" />
            실시간 출석
          </span>
        );
      case 'download':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold whitespace-nowrap">
            <Download className="w-3 h-3" />
            교안 다운로드
          </span>
        );
      case 'review':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold whitespace-nowrap">
            <Star className="w-3 h-3 text-amber-500" />
            수강후기 ★{rec.rating || 5}
          </span>
        );
      case 'question':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold whitespace-nowrap">
            <MessageCircleQuestion className="w-3 h-3" />
            1:1 멘토링 질의
          </span>
        );
      case 'comment':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-bold whitespace-nowrap">
            <MessageSquare className="w-3 h-3" />
            학습 댓글
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            <h2 className="text-base font-bold text-gray-900">
              구글 시트 다중 탭 실시간 세분화 모니터링 원장
            </h2>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            접속·강의수강·출석인증·교안다운로드·수강후기·1:1 질의를 학습자 연령/직군 정보와 자동 결합해 초 단위로 추적합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 보기 방식 전환 토글 */}
          <div className="inline-flex rounded-xl bg-gray-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('subdivided')}
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition ${
                viewMode === 'subdivided'
                  ? 'bg-white text-gray-950 shadow-sm'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5 text-indigo-600" />
              <span>세분화 이벤트 원장</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition ${
                viewMode === 'grouped'
                  ? 'bg-white text-gray-950 shadow-sm'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 text-blue-600" />
              <span>회원별 원본 시트</span>
            </button>
          </div>

          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 flex items-center gap-1.5 transition disabled:opacity-50"
            title="새로고침"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
            <span>새로고침</span>
          </button>

          <a
            href={GOOGLE_SHEET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>구글 시트 바로가기</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* 7종 세분화 활동 항목 필터 탭 (세분화 뷰 전용) */}
      {viewMode === 'subdivided' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: '전체 통합', count: filterCounts.all },
            { id: 'login', label: '플랫폼 접속', count: filterCounts.login },
            { id: 'room_entry', label: '강의실 입장', count: filterCounts.room_entry },
            { id: 'attendance', label: '실시간 출석', count: filterCounts.attendance },
            { id: 'download', label: '교안 다운로드', count: filterCounts.download },
            { id: 'review', label: '수강 후기·만족도', count: filterCounts.review },
            { id: 'qna', label: '1:1 질문·댓글', count: filterCounts.qna },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setEventFilter(tab.id as EventFilterType)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                eventFilter === tab.id
                  ? 'bg-gray-950 text-white shadow-sm'
                  : 'bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200/80'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  eventFilter === tab.id ? 'bg-white/20 text-white' : 'bg-white text-gray-700'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 검색 바 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              type="text"
              placeholder="학습자명, 강의명, 교육트랙, 자료명, 직군, 연령대 검색..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as PeriodFilterType)}
            className="px-3 py-1.5 text-xs font-bold rounded-xl border border-gray-200 bg-gray-50 text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">전체 기간</option>
            <option value="today">오늘 기록</option>
            <option value="7d">최근 7일</option>
            <option value="30d">최근 30일</option>
          </select>
        </div>

        <div className="text-xs text-gray-500 font-medium">
          조회 결과{' '}
          <strong className="text-gray-900">
            {viewMode === 'subdivided' ? filteredSubdivided.length : filteredLogs.length}
          </strong>
          건 (원본 로그인 시트 {logs.length}행)
        </div>
      </div>

      {/* 테이블 */}
      {viewMode === 'subdivided' ? (
        <div className="border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[480px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EBF3FA] text-[#1E3A8A] font-bold border-b border-gray-200 sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4 w-44 whitespace-nowrap">발생 일시</th>
                  <th className="py-3 px-4 w-48 whitespace-nowrap">학습자 (등급 · 연령 · 직군)</th>
                  <th className="py-3 px-4 w-36 whitespace-nowrap">세분화 활동 항목</th>
                  <th className="py-3 px-4 w-40 whitespace-nowrap">교육 트랙 (분야)</th>
                  <th className="py-3 px-4 min-w-[240px]">대상 과정 · 교안 및 상세 기록</th>
                  <th className="py-3 px-4 w-36 whitespace-nowrap">연동 시트 탭</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {filteredSubdivided.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-400">
                      {loading
                        ? '구글 시트 다중 탭 데이터를 실시간 분석 중입니다...'
                        : '선택한 필터 조건에 해당하는 활동 내역이 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  filteredSubdivided.map((rec) => (
                    <tr key={rec.id} className="hover:bg-blue-50/40 transition">
                      <td className="py-3 px-4 text-gray-600 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-gray-400 shrink-0" />
                          <span>{rec.timestamp || '-'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-gray-950 flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{rec.userName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
                            {rec.userRole}
                          </span>
                        </div>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {rec.ageGroup} · {rec.jobCategory}
                        </p>
                      </td>
                      <td className="py-3 px-4">{renderEventBadge(rec)}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {rec.lectureCategory}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-gray-900">{rec.targetTitle}</p>
                        <p className="text-[11px] text-gray-500 line-clamp-2 mt-0.5">
                          {rec.detailText}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          {rec.sourceSheet}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#EBF3FA] text-[#1E3A8A] font-bold border-b border-gray-200 sticky top-0 z-10">
                <tr>
                  <th className="py-3 px-4 w-44 whitespace-nowrap">회원명 (수혜 계층)</th>
                  <th className="py-3 px-4 w-48 whitespace-nowrap">접속일 (시간 포함)</th>
                  <th className="py-3 px-4 min-w-[200px]">강의실 입장 현황</th>
                  <th className="py-3 px-4 min-w-[200px]">자료 다운로드 현황</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-gray-400">
                      {loading ? '현황 데이터를 불러오는 중입니다...' : '아직 기록된 로그인 현황이 없습니다.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log, idx) => {
                    const uMeta = userLookup.get((log.userName || '').trim());
                    return (
                      <tr key={log.id || idx} className="hover:bg-blue-50/40 transition">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-gray-950 flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                            <span>{log.userName}</span>
                          </div>
                          {uMeta && (
                            <p className="text-[10px] text-gray-400 mt-0.5">
                              {resolveAgeDecade(uMeta.birthDate)} · {classifyJobGroup(uMeta.job)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-600 font-mono whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-gray-400" />
                            <span>{log.loginAt || '-'}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-700 whitespace-pre-wrap leading-relaxed">
                          {log.roomStatus && log.roomStatus !== '-' ? (
                            <div className="flex items-start gap-1.5">
                              <Video className="w-3.5 h-3.5 text-carrot shrink-0 mt-0.5" />
                              <span className="text-[11px] text-gray-800">{log.roomStatus}</span>
                            </div>
                          ) : (
                            <span className="text-gray-300">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-700 whitespace-pre-wrap leading-relaxed">
                          {log.downloadStatus && log.downloadStatus !== '-' ? (
                            <div className="flex items-start gap-1.5">
                              <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span className="text-[11px] text-gray-800">{log.downloadStatus}</span>
                            </div>
                          ) : (
                            <span className="text-gray-300">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
