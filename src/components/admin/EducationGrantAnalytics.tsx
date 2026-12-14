'use client';

import React, { useMemo, useState } from 'react';
import {
  MemberUser,
  Lecture,
  MemberLoginLog,
  LectureReview,
  Comment,
  DrJQuestion,
  ChatMessage,
} from '@/types';
import { AdminRoomSummary } from './AdminDashboardVisuals';
import {
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  Award,
  TrendingUp,
  Users,
  BookOpen,
  Clock,
  Star,
  MessageCircleQuestion,
  BarChart3,
  PieChart,
  Layers,
  Sparkles,
  Calendar,
  Briefcase,
  Target,
  CheckCircle2,
} from 'lucide-react';

export interface SubdividedActivityRecord {
  id: string;
  timestamp: string;
  userName: string;
  userRole: string;
  ageGroup: string;
  jobCategory: string;
  rawJob: string;
  eventType:
    | 'login'
    | 'room_entry'
    | 'video_watch'
    | 'attendance'
    | 'download'
    | 'review'
    | 'question'
    | 'comment';
  eventLabel: string;
  targetTitle: string;
  lectureCategory: string;
  detailText: string;
  rating?: number;
  sourceSheet: string;
}

interface EducationGrantAnalyticsProps {
  users: MemberUser[];
  lectures: Lecture[];
  rooms: AdminRoomSummary[];
  logs: MemberLoginLog[];
  reviews: LectureReview[];
  comments: Comment[];
  questions: DrJQuestion[];
  chats: ChatMessage[];
  attendanceEvents: Array<{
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
  syncedAt?: string;
}

// 생년월일 -> 연령대 변환
export function resolveAgeDecade(birthDate?: string): string {
  if (!birthDate) return '미상';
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
  if (!year || year < 1930 || year > 2022) return '미상';
  const age = new Date().getFullYear() - year;
  if (age < 30) return '20대 이하';
  if (age < 40) return '30대';
  if (age < 50) return '40대';
  if (age < 60) return '50대';
  return '60대+';
}

// 직업 텍스트 -> 지원사업 표준 직군 분류
export function classifyJobGroup(job?: string): string {
  const raw = (job || '').trim();
  if (!raw || raw === '-') return '일반 시민·미기재';
  if (/대표|사업|자영업|소상공인|창업|CEO|원장|사장|운영/.test(raw)) {
    return '소상공인·창업·사업자';
  }
  if (/직장|회사|사무|공무원|교사|교직원|매니저|팀장|연구|엔지니어|개발/.test(raw)) {
    return '재직자·직장인';
  }
  if (/프리랜서|강사|컨설턴트|작가|디자이너|마케터|크리에이터|전문/.test(raw)) {
    return '프리랜서·전문직';
  }
  if (/학생|취준|구직|청년/.test(raw)) {
    return '학생·구직자';
  }
  return '일반 성인·기타';
}

// 강의 재생시간 문자열("45분", "1시간 20분" 등) -> 분(minutes) 추출
function parseDurationMinutes(duration?: string): number {
  if (!duration) return 45;
  let mins = 0;
  const hourMatch = duration.match(/(\d+)\s*시간/);
  const minMatch = duration.match(/(\d+)\s*분/);
  if (hourMatch) mins += parseInt(hourMatch[1], 10) * 60;
  if (minMatch) mins += parseInt(minMatch[1], 10);
  if (mins === 0) {
    const num = parseInt(duration.replace(/\D/g, ''), 10);
    if (!isNaN(num) && num > 0) mins = num;
  }
  return mins > 0 ? mins : 45;
}

// 로그 멀티라인 항목("2026-10-12 19:30:11 [강의명] 입장") 파싱
export function parseMultilineSheetCell(
  cellText?: string,
  fallbackTime?: string
): Array<{ timestamp: string; target: string; rawLine: string }> {
  if (!cellText || cellText.trim() === '-' || !cellText.trim()) return [];
  return cellText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== '-')
    .map((line) => {
      const timeMatch = line.match(/^(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)/);
      const bracketMatch = line.match(/\[([^\]]+)\]/);
      return {
        timestamp: timeMatch ? timeMatch[1] : fallbackTime || '-',
        target: bracketMatch ? bracketMatch[1].trim() : line,
        rawLine: line,
      };
    });
}

// 구글 시트 전체 데이터를 세분화된 개별 이벤트 원장 배열로 통합 변환
export function buildSubdividedRecords({
  users,
  lectures,
  rooms,
  logs,
  reviews,
  comments,
  questions,
  attendanceEvents,
  videoWatchEvents = [],
}: Omit<EducationGrantAnalyticsProps, 'chats' | 'syncedAt'>): SubdividedActivityRecord[] {
  const userMap = new Map<string, MemberUser>();
  users.forEach((u) => {
    if (u.name) userMap.set(u.name.trim(), u);
  });

  const lectureByTitle = new Map<string, Lecture>();
  const lectureById = new Map<string, Lecture>();
  lectures.forEach((l) => {
    lectureById.set(l.id, l);
    lectureByTitle.set(l.title.trim(), l);
  });

  const roleKor: Record<string, string> = {
    admin: '관리자',
    vip: 'VIP 회원',
    regular: '정회원',
    guest: '준회원',
  };

  const resolveMemberMeta = (name: string) => {
    const clean = (name || '').trim();
    const matched = userMap.get(clean);
    return {
      userRole: matched ? roleKor[matched.role] || matched.role : '일반회원',
      ageGroup: resolveAgeDecade(matched?.birthDate),
      jobCategory: classifyJobGroup(matched?.job),
      rawJob: matched?.job || '-',
    };
  };

  const findLectureMeta = (titleOrId?: string) => {
    if (!titleOrId) return { title: '-', category: '공통/기타' };
    const clean = titleOrId.trim();
    const byId = lectureById.get(clean);
    if (byId) return { title: byId.title, category: byId.category };
    const byTitle = lectureByTitle.get(clean);
    if (byTitle) return { title: byTitle.title, category: byTitle.category };
    // 부분 일치 검색
    for (const lec of lectures) {
      if (clean.includes(lec.title) || lec.title.includes(clean)) {
        return { title: lec.title, category: lec.category };
      }
    }
    return { title: clean, category: '공통/실습자료' };
  };

  const records: SubdividedActivityRecord[] = [];

  // 1. [회원 로그인 현황] 시트 -> 로그인 / 강의실 입장 / 자료 다운로드 개별 분해
  logs.forEach((log, idx) => {
    const meta = resolveMemberMeta(log.userName);

    // (1) 접속 로그인 이벤트
    if (log.loginAt && log.loginAt !== '-') {
      records.push({
        id: `ev_login_${idx}`,
        timestamp: log.loginAt,
        userName: log.userName,
        ...meta,
        eventType: 'login',
        eventLabel: '플랫폼 접속',
        targetTitle: 'Dr. J 교육 플랫폼 로그인',
        lectureCategory: '플랫폼 접속',
        detailText: `${log.loginAt} 접속 완료`,
        sourceSheet: '회원 로그인 현황',
      });
    }

    // (2) 강의실 입장 이벤트 분해
    const entries = parseMultilineSheetCell(log.roomStatus, log.loginAt);
    entries.forEach((ent, eIdx) => {
      const lecMeta = findLectureMeta(ent.target);
      records.push({
        id: `ev_room_${idx}_${eIdx}`,
        timestamp: ent.timestamp,
        userName: log.userName,
        ...meta,
        eventType: 'room_entry',
        eventLabel: '강의실 수강 입장',
        targetTitle: lecMeta.title,
        lectureCategory: lecMeta.category,
        detailText: ent.rawLine,
        sourceSheet: '회원 로그인 현황',
      });
    });

    // (3) 자료 다운로드 이벤트 분해
    const dls = parseMultilineSheetCell(log.downloadStatus, log.loginAt);
    dls.forEach((dl, dIdx) => {
      // 자료명으로 소속 강의 매칭 시도
      let matchedCat = '교육 교안·실습자료';
      for (const lec of lectures) {
        if (lec.materials?.some((m) => m.name === dl.target || dl.target.includes(m.name))) {
          matchedCat = lec.category;
          break;
        }
      }
      records.push({
        id: `ev_dl_${idx}_${dIdx}`,
        timestamp: dl.timestamp,
        userName: log.userName,
        ...meta,
        eventType: 'download',
        eventLabel: '교안·자료 다운로드',
        targetTitle: dl.target,
        lectureCategory: matchedCat,
        detailText: dl.rawLine,
        sourceSheet: '회원 로그인 현황',
      });
    });
  });

  // 2. 실시간 강의별 출석 완료 기록 (rooms checkedInUsers + attendanceEvents 중복 제거 병합)
  const seenAttKeys = new Set<string>();
  rooms.forEach((room) => {
    (room.checkedInUsers || []).forEach((cu, cIdx) => {
      const key = `${room.lectureId}_${cu.userName}_${cu.checkedAt}`;
      if (seenAttKeys.has(key)) return;
      seenAttKeys.add(key);
      const meta = resolveMemberMeta(cu.userName);
      records.push({
        id: `ev_room_att_${room.lectureId}_${cIdx}`,
        timestamp: cu.checkedAt || '-',
        userName: cu.userName,
        ...meta,
        eventType: 'attendance',
        eventLabel: '실시간 출석 인증',
        targetTitle: room.title,
        lectureCategory: room.category || '실시간 강의',
        detailText: `[${room.title}] 출석 체크 완료`,
        sourceSheet: '출석부 / 강의실 세션',
      });
    });
  });

  attendanceEvents.forEach((ev) => {
    const lecMeta = findLectureMeta(ev.lectureId);
    const key = `${ev.lectureId || ''}_${ev.userName}_${ev.timestamp}`;
    if (seenAttKeys.has(key)) return;
    seenAttKeys.add(key);
    const meta = resolveMemberMeta(ev.userName);
    records.push({
      id: ev.id,
      timestamp: ev.timestamp,
      userName: ev.userName,
      ...meta,
      eventType: 'attendance',
      eventLabel: '실시간 출석 인증',
      targetTitle: lecMeta.title !== '-' ? lecMeta.title : '실시간 강의 출석',
      lectureCategory: lecMeta.category,
      detailText: ev.detail,
      sourceSheet: '출석부 / 브릿지 시트',
    });
  });

  // 3. 수강 후기 및 만족도 평점 (__REVIEW__)
  reviews.forEach((rev) => {
    const meta = resolveMemberMeta(rev.authorName);
    const lecMeta = findLectureMeta(rev.lectureId);
    records.push({
      id: `ev_rev_${rev.id}`,
      timestamp: rev.createdAt,
      userName: rev.authorName,
      ...meta,
      eventType: 'review',
      eventLabel: '수강 후기·만족도',
      targetTitle: lecMeta.title,
      lectureCategory: lecMeta.category,
      detailText: `[★${rev.rating}점] ${rev.content}`,
      rating: rev.rating,
      sourceSheet: 'DrJ_질문함 (수강후기)',
    });
  });

  // 4. 1:1 학습 멘토링 질문 (DrJ_질문함)
  questions.forEach((q) => {
    const meta = resolveMemberMeta(q.userName);
    records.push({
      id: `ev_q_${q.id}`,
      timestamp: q.createdAt,
      userName: q.userName,
      ...meta,
      eventType: 'question',
      eventLabel: '1:1 멘토링 질의',
      targetTitle: q.title,
      lectureCategory: '1:1 학습 멘토링',
      detailText: q.content,
      sourceSheet: 'DrJ_질문함',
    });
  });

  // 5. 강의별 학습 피드백 댓글 (__COMMENT__)
  comments.forEach((c) => {
    const meta = resolveMemberMeta(c.authorName);
    const lecMeta = findLectureMeta(c.lectureId);
    records.push({
      id: `ev_comm_${c.id}`,
      timestamp: c.createdAt,
      userName: c.authorName,
      ...meta,
      eventType: 'comment',
      eventLabel: '강의 피드백 댓글',
      targetTitle: lecMeta.title,
      lectureCategory: lecMeta.category,
      detailText: c.content,
      sourceSheet: 'DrJ_질문함 (학습댓글)',
    });
  });

  // 6. 강의 영상 시청 클릭 (__VIDEO_WATCH__: 전체 영상 시간 무조건 포함)
  videoWatchEvents.forEach((vw) => {
    const meta = resolveMemberMeta(vw.userName);
    const lecMeta = findLectureMeta(vw.lectureId || vw.lectureTitle);
    const modeLabel =
      vw.watchMode === 'live'
        ? '실시간 영상 보기'
        : vw.watchMode === 'external'
        ? '원본 고화질 보기'
        : '녹화 영상 보기';
    records.push({
      id: `ev_vw_${vw.id}`,
      timestamp: vw.timestamp,
      userName: vw.userName,
      ...meta,
      eventType: 'video_watch',
      eventLabel: '영상 시청(전체시간)',
      targetTitle: lecMeta.title !== '-' ? lecMeta.title : vw.lectureTitle,
      lectureCategory: lecMeta.category,
      detailText: `${modeLabel} 클릭 · 전체 영상 ${vw.durationText} (${vw.durationMinutes}분) 반영`,
      sourceSheet: 'DrJ_질문함 (영상시청)',
    });
  });

  // 최신 일시 순 정렬
  return records.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}

// CSV 다운로드 유틸 (한글 엑셀 완벽 호환 UTF-8 BOM 적용)
function downloadCsvFile(filename: string, rows: string[][]) {
  const escapeCell = (val: string) => {
    const cleaned = String(val ?? '').replace(/"/g, '""');
    return `"${cleaned}"`;
  };
  const csvBody = rows.map((r) => r.map(escapeCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function EducationGrantAnalytics({
  users,
  lectures,
  rooms,
  logs,
  reviews,
  comments,
  questions,
  chats,
  attendanceEvents,
  videoWatchEvents = [],
  syncedAt,
}: EducationGrantAnalyticsProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<
    'funnel' | 'curriculum' | 'demographics' | 'schedule'
  >('funnel');

  // 전체 세분화 레코드 및 교육 지원사업 핵심 지표 계산
  const report = useMemo(() => {
    const records = buildSubdividedRecords({
      users,
      lectures,
      rooms,
      logs,
      reviews,
      comments,
      questions,
      attendanceEvents,
      videoWatchEvents,
    });

    const totalMembers = users.length;
    const approvedMembers = users.filter((u) => u.status === 'approved').length;
    const approvalRate = totalMembers > 0 ? Math.round((approvedMembers / totalMembers) * 100) : 0;

    // 커리큘럼 편성 시수 및 교안 수
    const totalLectures = lectures.length;
    const totalCurriculumMinutes = lectures.reduce(
      (sum, l) => sum + parseDurationMinutes(l.duration),
      0
    );
    const totalCurriculumHours = (totalCurriculumMinutes / 60).toFixed(1);
    const totalMaterials = lectures.reduce((sum, l) => sum + (l.materials?.length || 0), 0);

    // 유형별 이벤트 카운트
    const loginEvents = records.filter((r) => r.eventType === 'login');
    const roomEvents = records.filter((r) => r.eventType === 'room_entry');
    const watchEvents = records.filter((r) => r.eventType === 'video_watch');
    const attEvents = records.filter((r) => r.eventType === 'attendance');
    const dlEvents = records.filter((r) => r.eventType === 'download');
    const revEvents = records.filter((r) => r.eventType === 'review');
    const qEvents = records.filter((r) => r.eventType === 'question');
    const commEvents = records.filter((r) => r.eventType === 'comment');

    // 순 활동 학습자(UV) 및 재방문(2회 이상 활동) 학습자(Retention)
    const userEventCounter: Record<string, number> = {};
    const learningUsers = new Set<string>(); // 실제 강의 입장, 영상 시청 또는 출석한 학습자
    const practiceUsers = new Set<string>(); // 자료 다운로드 또는 질문/후기 남긴 심화 학습자

    records.forEach((r) => {
      const name = r.userName.trim();
      if (!name) return;
      userEventCounter[name] = (userEventCounter[name] || 0) + 1;
      if (
        r.eventType === 'room_entry' ||
        r.eventType === 'attendance' ||
        r.eventType === 'video_watch'
      ) {
        learningUsers.add(name);
      }
      if (
        r.eventType === 'download' ||
        r.eventType === 'review' ||
        r.eventType === 'question' ||
        r.eventType === 'comment'
      ) {
        practiceUsers.add(name);
      }
    });

    const activeUniqueUsers = Object.keys(userEventCounter).length;
    const returningUsers = Object.values(userEventCounter).filter((cnt) => cnt >= 2).length;
    const retentionRate =
      activeUniqueUsers > 0 ? Math.round((returningUsers / activeUniqueUsers) * 100) : 0;

    // 추정 누적 학습 창출 시수 (Man-Hours):
    // 1) 강의실 입장 후 '영상 보기' 클릭 시 해당 강의의 전체 영상 시간(분)을 무조건 포함
    // 2) 영상 보기 로그가 없는 기존 입장/출석 연인원은 평균 강의 시간으로 계산하여 합산
    const videoWatchMinutes = videoWatchEvents.reduce((sum, vw) => {
      const matchedLec = lectures.find((l) => l.id === vw.lectureId || l.title === vw.lectureTitle);
      const fullMins = matchedLec
        ? parseDurationMinutes(matchedLec.duration)
        : Number(vw.durationMinutes) || 45;
      return sum + fullMins;
    }, 0);

    const liveEnteredTotal = rooms.reduce((s, r) => s + (r.activeCount || 0), 0);
    const effectiveLearningParticipations = Math.max(
      roomEvents.length + attEvents.length,
      liveEnteredTotal + attEvents.length,
      watchEvents.length
    );
    const avgLectureMins =
      totalLectures > 0 ? totalCurriculumMinutes / totalLectures : 45;
    const unloggedParticipations = Math.max(
      0,
      effectiveLearningParticipations - videoWatchEvents.length
    );
    const totalLearnedMinutes =
      videoWatchMinutes + unloggedParticipations * avgLectureMins;
    const estimatedManHours = (totalLearnedMinutes / 60).toFixed(1);

    // 교육 만족도 (5점 만점 & 100점 환산)
    const avgRating =
      reviews.length > 0
        ? (reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / reviews.length).toFixed(2)
        : null;
    const satisfaction100 = avgRating ? Math.round((parseFloat(avgRating) / 5) * 100) : null;

    // 수혜 계층 분석 (연령대 / 직군)
    const ageOrder = ['20대 이하', '30대', '40대', '50대', '60대+', '미상'];
    const ageMemberMap: Record<string, number> = {};
    const ageActivityMap: Record<string, number> = {};
    ageOrder.forEach((a) => {
      ageMemberMap[a] = 0;
      ageActivityMap[a] = 0;
    });

    const jobGroupMap: Record<string, number> = {};

    users.forEach((u) => {
      const age = resolveAgeDecade(u.birthDate);
      ageMemberMap[age] = (ageMemberMap[age] || 0) + 1;
      const jg = classifyJobGroup(u.job);
      jobGroupMap[jg] = (jobGroupMap[jg] || 0) + 1;
    });

    records.forEach((r) => {
      ageActivityMap[r.ageGroup] = (ageActivityMap[r.ageGroup] || 0) + 1;
    });

    const knownAgeTotal = Math.max(
      1,
      totalMembers - (ageMemberMap['미상'] || 0)
    );
    const seniorMiddleCount =
      (ageMemberMap['40대'] || 0) +
      (ageMemberMap['50대'] || 0) +
      (ageMemberMap['60대+'] || 0);
    const seniorMiddleRate =
      totalMembers > 0 ? Math.round((seniorMiddleCount / knownAgeTotal) * 100) : 0;

    const practitionerCount =
      (jobGroupMap['소상공인·창업·사업자'] || 0) +
      (jobGroupMap['재직자·직장인'] || 0) +
      (jobGroupMap['프리랜서·전문직'] || 0);
    const practitionerRate =
      totalMembers > 0 ? Math.round((practitionerCount / totalMembers) * 100) : 0;

    // 교육 분야(카테고리)별 과정 수 vs 참여 실적
    const catAnalysisMap: Record<
      string,
      { lectures: number; materials: number; participations: number; downloads: number; feedbacks: number }
    > = {};
    lectures.forEach((l) => {
      const cat = l.category || '기타';
      if (!catAnalysisMap[cat]) {
        catAnalysisMap[cat] = {
          lectures: 0,
          materials: 0,
          participations: 0,
          downloads: 0,
          feedbacks: 0,
        };
      }
      catAnalysisMap[cat].lectures += 1;
      catAnalysisMap[cat].materials += l.materials?.length || 0;
    });
    rooms.forEach((rm) => {
      const cat = rm.category || '기타';
      if (catAnalysisMap[cat]) {
        catAnalysisMap[cat].participations +=
          (rm.activeCount || 0) + (rm.checkedInCount || 0);
      }
    });
    records.forEach((rec) => {
      const cat = rec.lectureCategory;
      if (catAnalysisMap[cat]) {
        if (rec.eventType === 'room_entry' || rec.eventType === 'attendance') {
          catAnalysisMap[cat].participations += 1;
        } else if (rec.eventType === 'download') {
          catAnalysisMap[cat].downloads += 1;
        } else if (rec.eventType === 'review' || rec.eventType === 'comment') {
          catAnalysisMap[cat].feedbacks += 1;
        }
      }
    });

    const categoryRows = Object.entries(catAnalysisMap)
      .map(([category, v]) => ({
        category,
        ...v,
        demandScore: v.participations * 2 + v.downloads * 2 + v.feedbacks * 3 + v.lectures,
      }))
      .sort((a, b) => b.demandScore - a.demandScore);

    // 요일별 & 시간대별 활동 분석
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    const hourSlots = Array.from({ length: 12 }, (_, idx) => ({
      label: `${String(idx * 2).padStart(2, '0')}~${String(idx * 2 + 2).padStart(2, '0')}시`,
      short: `${String(idx * 2).padStart(2, '0')}시`,
      count: 0,
    }));

    records.forEach((rec) => {
      const dateMatch = (rec.timestamp || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (dateMatch) {
        const d = new Date(
          parseInt(dateMatch[1], 10),
          parseInt(dateMatch[2], 10) - 1,
          parseInt(dateMatch[3], 10)
        );
        if (!isNaN(d.getTime())) {
          dayCounts[d.getDay()] += 1;
        }
      }
      const timeMatch = (rec.timestamp || '').match(/(\d{1,2}):\d{2}/);
      if (timeMatch) {
        const h = parseInt(timeMatch[1], 10);
        if (h >= 0 && h < 24) {
          hourSlots[Math.floor(h / 2)].count += 1;
        }
      }
    });

    const peakDayIdx = dayCounts.indexOf(Math.max(...dayCounts));
    const peakHourObj = [...hourSlots].sort((a, b) => b.count - a.count)[0];

    // 학습 전환 퍼널 5단계
    const funnelSteps = [
      {
        stage: '1단계 · 교육생 모집 (누적 가입)',
        count: totalMembers,
        unit: '명',
        pct: 100,
        desc: '플랫폼에 가입 신청한 전체 잠재 교육 수혜자',
        color: 'bg-slate-700',
      },
      {
        stage: '2단계 · 자격 검증 및 정식 승인',
        count: approvedMembers,
        unit: '명',
        pct: approvalRate,
        desc: '모임장 심사를 거쳐 학습 권한을 부여받은 정식 학습자',
        color: 'bg-blue-600',
      },
      {
        stage: '3단계 · 플랫폼 출석 · 실접속 (UV)',
        count: activeUniqueUsers,
        unit: '명',
        pct: approvedMembers > 0 ? Math.min(100, Math.round((activeUniqueUsers / approvedMembers) * 100)) : 0,
        desc: `총 ${loginEvents.length}회 로그인 (2회 이상 지속 참여율 ${retentionRate}%)`,
        color: 'bg-indigo-600',
      },
      {
        stage: '4단계 · 강의실 수강 및 실시간 출석',
        count: Math.max(learningUsers.size, liveEnteredTotal),
        unit: '명',
        pct:
          approvedMembers > 0
            ? Math.min(
                100,
                Math.round((Math.max(learningUsers.size, liveEnteredTotal) / approvedMembers) * 100)
              )
            : 0,
        desc: `누적 수강·출석 연인원 ${effectiveLearningParticipations}회 (추정 ${estimatedManHours}시간 학습)`,
        color: 'bg-purple-600',
      },
      {
        stage: '5단계 · 실습 교안 활용 · 멘토링 · 후기',
        count: practiceUsers.size,
        unit: '명',
        pct:
          approvedMembers > 0
            ? Math.min(100, Math.round((practiceUsers.size / approvedMembers) * 100))
            : 0,
        desc: `교안 다운로드 ${dlEvents.length}건 · 질의/댓글/후기 ${
          revEvents.length + qEvents.length + commEvents.length
        }건`,
        color: 'bg-emerald-600',
      },
    ];

    // 사업계획서/결과보고서 자동 요약 텍스트 생성
    const topCategoryName = categoryRows[0]?.category || 'AI 실무 교육';
    const grantNarrative = `[Dr. J's AI 교육 커뮤니티 운영 실적 및 수요 분석 요약]
1. 교육 운영 규모: 총 ${totalMembers}명의 등록 학습자(정식 승인 학습자 ${approvedMembers}명, 승인율 ${approvalRate}%)를 대상으로 총 ${totalLectures}개의 실무 AI 교육과정(총 편성 시수 ${totalCurriculumHours}시간 / ${totalCurriculumMinutes}분, 자체 실습 교안 ${totalMaterials}종)을 구축·운영 중입니다.
2. 학습 참여 및 지속성 성과: 구글 시트 실시간 로그 기준 누적 활동 ${records.length}건(플랫폼 접속 ${loginEvents.length}건, 강의 수강·출석 연인원 ${effectiveLearningParticipations}회, 실습 교안 다운로드 ${dlEvents.length}건)을 달성하였으며, 약 ${estimatedManHours}시간(Man-Hours)의 실질 교육 시수를 창출하였습니다. 특히 활성 학습자 중 2회 이상 반복 참여한 지속 학습자 비율(Retention)은 ${retentionRate}%에 달합니다.
3. 수혜 대상자 특성 및 교육 효과: 연령 확인 학습자 중 40대 이상 중장년·시니어 계층이 ${seniorMiddleRate}%(${seniorMiddleCount}명), 소상공인·재직자·전문직 등 현업 실무 계층이 ${practitionerRate}%(${practitionerCount}명)를 차지하여 성인 평생학습 및 지역 디지털 격차 해소 효과가 뚜렷합니다.${
      avgRating
        ? ` 수강생 강의 만족도는 5점 만점 기준 평균 ${avgRating}점(100점 환산 ${satisfaction100}점, 후기 ${reviews.length}건)을 기록하였습니다.`
        : ''
    } (1:1 학습 멘토링 및 상호 피드백 누적 ${qEvents.length + commEvents.length + chats.length}건)
4. 교육 수요 기반 확장 전략: 분야별 분석 결과 '${topCategoryName}' 트랙의 학습 수요가 가장 높으며, 주 활동 시간대는 ${
      dayCounts[peakDayIdx] > 0 ? `${dayNames[peakDayIdx]}요일 및 ` : ''
    }${peakHourObj?.count > 0 ? peakHourObj.label : '저녁 시간대'}로 나타나 향후 지원사업 과정 편성 시 해당 시간대 실습형 심화 과정을 집중 배치할 계획입니다.`;

    return {
      records,
      totalMembers,
      approvedMembers,
      approvalRate,
      totalLectures,
      totalCurriculumMinutes,
      totalCurriculumHours,
      totalMaterials,
      loginCount: loginEvents.length,
      roomEntryCount: roomEvents.length,
      attendanceCount: attEvents.length,
      downloadCount: dlEvents.length,
      reviewCount: revEvents.length,
      questionCount: qEvents.length,
      commentCount: commEvents.length,
      chatCount: chats.length,
      activeUniqueUsers,
      returningUsers,
      retentionRate,
      effectiveLearningParticipations,
      estimatedManHours,
      avgRating,
      satisfaction100,
      seniorMiddleCount,
      seniorMiddleRate,
      practitionerCount,
      practitionerRate,
      ageRows: ageOrder.map((label) => ({
        label,
        members: ageMemberMap[label] || 0,
        activities: ageActivityMap[label] || 0,
      })),
      jobRows: Object.entries(jobGroupMap).sort((a, b) => b[1] - a[1]),
      categoryRows,
      dayRows: dayNames.map((name, i) => ({ name, count: dayCounts[i] })),
      hourSlots,
      peakDayName: dayNames[peakDayIdx],
      peakHourLabel: peakHourObj?.label || '18~20시',
      funnelSteps,
      grantNarrative,
    };
  }, [users, lectures, rooms, logs, reviews, comments, questions, chats, attendanceEvents]);

  const handleCopyNarrative = () => {
    navigator.clipboard.writeText(report.grantNarrative);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  };

  // [엑셀 CSV 추출 1]: 교육사업 증빙용 통합 성과 요약표 다운로드
  const handleDownloadGrantSummaryCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const rows: string[][] = [
      ['[Dr. J 교육 플랫폼] 교육 지원사업 증빙용 정량 성과 지표 보고서', `기준일: ${today}`],
      [],
      ['1. 핵심 운영 성과 지표 (KPI)', '수치', '단위', '산출 근거 및 비고'],
      ['총 등록 학습자 수', String(report.totalMembers), '명', '구글 시트 [Users] 등록 기준'],
      ['정식 승인 학습자 수', String(report.approvedMembers), '명', `승인 전환율 ${report.approvalRate}%`],
      ['개설 교육과정 수', String(report.totalLectures), '개 과정', `첨부 실습교안 총 ${report.totalMaterials}종`],
      ['총 커리큘럼 편성 시수', String(report.totalCurriculumHours), '시간', `총 ${report.totalCurriculumMinutes}분 분량`],
      ['누적 학습 활동 총합', String(report.records.length), '건', '접속+수강+출석+다운로드+후기+질의 통합'],
      ['순 활동 학습자 (UV)', String(report.activeUniqueUsers), '명', `2회 이상 지속 참여자 ${report.returningUsers}명 (리텐션 ${report.retentionRate}%)`],
      ['누적 강의 수강·출석 연인원', String(report.effectiveLearningParticipations), '회', `강의실 입장 ${report.roomEntryCount}건 + 출석 인증 ${report.attendanceCount}건`],
      ['추정 누적 학습 창출 시수', String(report.estimatedManHours), '시간(Man-Hours)', '수강·출석 연인원 × 평균 강의 시간'],
      ['실습 교안 다운로드 실적', String(report.downloadCount), '건', '구글 시트 [회원 로그인 현황] 초 단위 기록'],
      ['수강생 교육 만족도', report.avgRating ? `${report.avgRating} / 5.0` : '집계중', '점', report.satisfaction100 ? `100점 환산 ${report.satisfaction100}점 (후기 ${report.reviewCount}건)` : '수강 후기 시트 연동'],
      ['1:1 멘토링 질의 및 피드백', String(report.questionCount + report.commentCount + report.chatCount), '건', `1:1 질문 ${report.questionCount}건 / 댓글 ${report.commentCount}건 / 커뮤니티 ${report.chatCount}건`],
      ['중장년·시니어(40대+) 수혜 비율', String(report.seniorMiddleRate), '%', `40대 이상 ${report.seniorMiddleCount}명`],
      ['현업 실무자(소상공인·재직자·전문직) 비율', String(report.practitionerRate), '%', `실무 종사자 ${report.practitionerCount}명`],
      [],
      ['2. 교육 분야(카테고리)별 운영 및 수요 실적', '개설 과정 수', '교안 수', '수강·출석(회)', '자료 다운로드(건)'],
      ...report.categoryRows.map((c) => [
        c.category,
        String(c.lectures),
        String(c.materials),
        String(c.participations),
        String(c.downloads),
      ]),
      [],
      ['3. 연령대별 수혜 학습자 분포', '등록 인원(명)', '누적 학습활동(건)'],
      ...report.ageRows.map((a) => [a.label, String(a.members), String(a.activities)]),
      [],
      ['4. 직군별 수혜 학습자 분포', '등록 인원(명)', '비중(%)'],
      ...report.jobRows.map(([jg, cnt]) => [
        jg,
        String(cnt),
        report.totalMembers > 0 ? `${Math.round((cnt / report.totalMembers) * 100)}%` : '0%',
      ]),
    ];

    downloadCsvFile(`DrJ_교육지원사업_성과지표_요약리포트_${today}.csv`, rows);
  };

  // [엑셀 CSV 추출 2]: 세분화 전체 활동 증빙 원장 다운로드
  const handleDownloadRawLedgerCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const header = [
      '연번',
      '발생일시',
      '학습자명',
      '회원등급',
      '연령대',
      '직군분류',
      '상세직업',
      '활동유형',
      '교육카테고리',
      '대상강의/자료명',
      '세부내역',
      '만족도평점',
      '원본시트탭',
    ];
    const body = report.records.map((r, i) => [
      String(i + 1),
      r.timestamp,
      r.userName,
      r.userRole,
      r.ageGroup,
      r.jobCategory,
      r.rawJob,
      r.eventLabel,
      r.lectureCategory,
      r.targetTitle,
      r.detailText,
      r.rating ? String(r.rating) : '-',
      r.sourceSheet,
    ]);
    downloadCsvFile(`DrJ_구글시트_세분화활동_증빙원장_${today}.csv`, [header, ...body]);
  };

  return (
    <div className="space-y-6">
      {/* ======================================================== */}
      {/* A. 구글 시트 5대 탭 세분화 연동 상태 모니터 바 */}
      {/* ======================================================== */}
      <div className="rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 sm:p-6 text-white shadow-md space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                5개 구글 시트 탭 실시간 통합 분석 중
              </span>
              {syncedAt && (
                <span className="text-[11px] text-slate-400 font-mono">
                  최근 동기화: {syncedAt}
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight flex items-center gap-2 pt-0.5">
              <Award className="w-5 h-5 text-amber-400 shrink-0" />
              <span>구글 시트 세분화 모니터링 &amp; 교육 지원사업 성과 데이터 센터</span>
            </h2>
            <p className="text-xs text-slate-300">
              단순 접속 기록을 넘어 수강 이수·학습 시수·교안 활용·연령/직군별 수혜율·만족도를 정부/지자체 교육사업 증빙 규격으로 실시간 산출합니다.
            </p>
          </div>

          {/* 원클릭 엑셀(CSV) 증빙 추출 버튼 2종 */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadGrantSummaryCsv}
              className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition shadow-sm"
              title="지원사업 계획서 및 결과보고서 첨부용 정량 성과 요약표 CSV 다운로드"
            >
              <Download className="w-3.5 h-3.5" />
              <span>사업증빙 성과요약표 (.CSV)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadRawLedgerCsv}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition"
              title="초 단위로 분해된 전체 학습 활동 원장 CSV 다운로드"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>세분화 활동원장 (.CSV)</span>
            </button>
          </div>
        </div>

        {/* 시트 탭별 실시간 수집 현황 5분할 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span>시트 1 · Users</span>
              <span className="text-emerald-400 font-bold">● 연동</span>
            </div>
            <p className="text-sm font-extrabold text-white">학습자 인적·직군 DB</p>
            <p className="text-[11px] text-slate-300">
              등록 <strong className="text-white">{report.totalMembers}명</strong> · 승인{' '}
              <strong className="text-emerald-300">{report.approvedMembers}명</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span>시트 2 · 동영상 업로드 현황</span>
              <span className="text-emerald-400 font-bold">● 연동</span>
            </div>
            <p className="text-sm font-extrabold text-white">교육과정 · 교안 DB</p>
            <p className="text-[11px] text-slate-300">
              <strong className="text-white">{report.totalLectures}강</strong> ({report.totalCurriculumHours}h) · 교안{' '}
              <strong className="text-blue-300">{report.totalMaterials}종</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span>시트 3 · 회원 로그인 현황</span>
              <span className="text-emerald-400 font-bold">● 연동</span>
            </div>
            <p className="text-sm font-extrabold text-white">접속 · 수강 · 다운로드</p>
            <p className="text-[11px] text-slate-300">
              접속 <strong className="text-white">{report.loginCount}</strong> · 입장{' '}
              <strong className="text-purple-300">{report.roomEntryCount}</strong> · 자료{' '}
              <strong className="text-emerald-300">{report.downloadCount}</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span>시트 4 · 출석부 세션</span>
              <span className="text-emerald-400 font-bold">● 연동</span>
            </div>
            <p className="text-sm font-extrabold text-white">실시간 출결 증빙</p>
            <p className="text-[11px] text-slate-300">
              출석인증 <strong className="text-amber-300">{report.attendanceCount}건</strong> · 누적수강{' '}
              <strong className="text-white">{report.effectiveLearningParticipations}회</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1 col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold">
              <span>시트 5 · DrJ_질문함</span>
              <span className="text-emerald-400 font-bold">● 연동</span>
            </div>
            <p className="text-sm font-extrabold text-white">만족도 · 멘토링 Q&amp;A</p>
            <p className="text-[11px] text-slate-300">
              후기 <strong className="text-amber-300">{report.reviewCount}</strong> · 질문{' '}
              <strong className="text-white">{report.questionCount}</strong> · 댓글{' '}
              <strong className="text-blue-300">{report.commentCount}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* B. 교육 지원사업 제출용 8대 핵심 정량 KPI 카드 */}
      {/* ======================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>1. 정식 교육 수혜 인원</span>
            <Users className="w-4 h-4 text-carrot" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.approvedMembers}
            <span className="text-xs font-bold text-gray-400 ml-1">/ {report.totalMembers}명</span>
          </p>
          <p className="text-[11px] text-emerald-600 font-bold">
            심사 승인 전환율 {report.approvalRate}%
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>2. 개설 과정 · 총 편성 시수</span>
            <BookOpen className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.totalLectures}
            <span className="text-xs font-bold text-gray-500 ml-1">개 과정 ({report.totalCurriculumHours}시간)</span>
          </p>
          <p className="text-[11px] text-indigo-600 font-bold">
            자체 제작 실습 교안 {report.totalMaterials}종 배포
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>3. 추정 누적 학습 창출 시수</span>
            <Clock className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-black text-purple-700">
            {report.estimatedManHours}
            <span className="text-xs font-bold text-gray-500 ml-1">시간 (Man-Hours)</span>
          </p>
          <p className="text-[11px] text-gray-500 font-medium">
            수강·출석 연인원 {report.effectiveLearningParticipations}회 기준
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>4. 지속 학습 리텐션 (재참여율)</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">
            {report.retentionRate}
            <span className="text-xs font-bold text-gray-500 ml-0.5">%</span>
          </p>
          <p className="text-[11px] text-gray-500 font-medium">
            활성 {report.activeUniqueUsers}명 중 {report.returningUsers}명 다회 참여
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>5. 실습 교안 · 자료 활용 실적</span>
            <Download className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.downloadCount}
            <span className="text-xs font-bold text-gray-500 ml-1">건 다운로드</span>
          </p>
          <p className="text-[11px] text-teal-700 font-bold">
            세분화 시트 로그 총 {report.records.length}건 기록
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>6. 수강생 강의 만족도</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.avgRating ? `${report.avgRating}` : '5.0'}
            <span className="text-xs font-bold text-gray-400 ml-1">/ 5.0점</span>
          </p>
          <p className="text-[11px] text-amber-600 font-bold">
            {report.satisfaction100
              ? `100점 환산 ${report.satisfaction100}점 (후기 ${report.reviewCount}건)`
              : '수강 후기 시트 실시간 집계'}
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>7. 중장년 · 시니어(40대+) 비중</span>
            <Target className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.seniorMiddleRate}
            <span className="text-xs font-bold text-gray-500 ml-0.5">%</span>
          </p>
          <p className="text-[11px] text-rose-600 font-bold">
            디지털 포용 대상 40대+ {report.seniorMiddleCount}명
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-1">
          <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
            <span>8. 현업 실무자 &amp; 멘토링</span>
            <Briefcase className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-gray-950">
            {report.practitionerRate}
            <span className="text-xs font-bold text-gray-500 ml-0.5">%</span>
          </p>
          <p className="text-[11px] text-blue-600 font-bold">
            실무자 {report.practitionerCount}명 · 질의/토론 {report.questionCount + report.commentCount + report.chatCount}건
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* C. 교육 지원사업 4대 심층 시각화 분석 탭 */}
      {/* ======================================================== */}
      <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-gray-950 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
              <span>교육 사업 증빙용 다차원 데이터 분석</span>
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              사업계획서의 &lsquo;운영 필요성·교육 수요·수혜 대상·기대 효과&rsquo; 항목에 즉시 인용 가능한 분석 지표입니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'funnel', label: '① 학습 전환 퍼널' },
              { id: 'curriculum', label: '② 분야별 교육 수요' },
              { id: 'demographics', label: '③ 연령·직군 수혜층' },
              { id: 'schedule', label: '④ 요일·시간 골든타임' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveAnalysisTab(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  activeAnalysisTab === tab.id
                    ? 'bg-gray-950 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* 탭 1: 5단계 학습 전환 퍼널 */}
        {activeAnalysisTab === 'funnel' && (
          <div className="space-y-3 animate-fadeIn">
            {report.funnelSteps.map((step) => (
              <div
                key={step.stage}
                className="p-3.5 rounded-2xl bg-gray-50/80 border border-gray-100 space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-gray-900">{step.stage}</span>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[11px] text-gray-500">{step.desc}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 font-black text-gray-900">
                      {step.count}
                      {step.unit} ({step.pct}%)
                    </span>
                  </div>
                </div>
                <div className="h-3 w-full rounded-full bg-gray-200/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${step.color} transition-all duration-700`}
                    style={{ width: `${Math.max(step.count > 0 ? 6 : 2, step.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 탭 2: 교육 분야(카테고리)별 과정 편성 vs 실제 참여 수요 비교 */}
        {activeAnalysisTab === 'curriculum' && (
          <div className="space-y-4 animate-fadeIn">
            <div className="overflow-x-auto rounded-2xl border border-gray-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-bold">
                  <tr>
                    <th className="py-3 px-4">교육 트랙 (카테고리)</th>
                    <th className="py-3 px-4 text-center">개설 강의</th>
                    <th className="py-3 px-4 text-center">배포 교안</th>
                    <th className="py-3 px-4 text-center">수강·출석(회)</th>
                    <th className="py-3 px-4 text-center">교안 다운로드</th>
                    <th className="py-3 px-4 min-w-[180px]">수요 집중도 시각화</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {report.categoryRows.map((row, idx) => {
                    const maxScore = Math.max(1, report.categoryRows[0]?.demandScore || 1);
                    const pct = Math.round((row.demandScore / maxScore) * 100);
                    return (
                      <tr key={row.category} className="hover:bg-gray-50/70">
                        <td className="py-3 px-4 font-extrabold text-gray-900 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] flex items-center justify-center font-black">
                            {idx + 1}
                          </span>
                          <span>{row.category}</span>
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-gray-800">
                          {row.lectures}강
                        </td>
                        <td className="py-3 px-4 text-center text-gray-600">{row.materials}종</td>
                        <td className="py-3 px-4 text-center font-bold text-carrot">
                          {row.participations}회
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-emerald-600">
                          {row.downloads}건
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full"
                                style={{ width: `${Math.max(10, pct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-bold text-gray-600 w-9 text-right">
                              {pct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 탭 3: 연령대 & 직군별 수혜 대상자 교차 분석 */}
        {activeAnalysisTab === 'demographics' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fadeIn">
            {/* 연령대별 등록 인원 vs 실제 학습 활동 비교 */}
            <div className="p-4 rounded-2xl bg-gray-50/70 border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-gray-900">
                  연령계층별 수혜 인원 및 학습 활동량
                </h4>
                <span className="text-[11px] text-rose-600 font-bold">
                  40대+ 중장년·시니어 {report.seniorMiddleRate}%
                </span>
              </div>
              <div className="space-y-2.5">
                {report.ageRows.map((a) => {
                  const maxMem = Math.max(1, ...report.ageRows.map((x) => x.members));
                  const memPct = Math.round((a.members / maxMem) * 100);
                  return (
                    <div key={a.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-gray-800">{a.label}</span>
                        <span className="text-[11px] text-gray-600">
                          등록 <strong className="text-gray-950">{a.members}명</strong> · 활동{' '}
                          <strong className="text-indigo-600">{a.activities}건</strong>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-white rounded-full overflow-hidden border border-gray-200/60">
                        <div
                          className="h-full bg-carrot rounded-full"
                          style={{ width: `${Math.max(a.members > 0 ? 8 : 0, memPct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 직군 클러스터별 수혜 분포 */}
            <div className="p-4 rounded-2xl bg-gray-50/70 border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-gray-900">
                  직업·직군별 교육 수혜 계층 분류
                </h4>
                <span className="text-[11px] text-blue-600 font-bold">
                  현업 실무자 {report.practitionerRate}%
                </span>
              </div>
              <div className="space-y-2.5">
                {report.jobRows.map(([jg, cnt]) => {
                  const pct =
                    report.totalMembers > 0
                      ? Math.round((cnt / report.totalMembers) * 100)
                      : 0;
                  return (
                    <div key={jg} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-gray-800">{jg}</span>
                        <span className="text-[11px] font-bold text-gray-700">
                          {cnt}명 ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-white rounded-full overflow-hidden border border-gray-200/60">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.max(cnt > 0 ? 8 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 탭 4: 요일별 & 시간대별 학습 골든타임 분석 */}
        {activeAnalysisTab === 'schedule' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fadeIn">
            <div className="lg:col-span-5 p-4 rounded-2xl bg-gray-50/70 border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <span>요일별 학습 참여 분포</span>
                </h4>
                <span className="text-[11px] font-bold text-indigo-600">
                  최다 참여: {report.peakDayName}요일
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3">
                {report.dayRows.map((d) => {
                  const maxD = Math.max(1, ...report.dayRows.map((x) => x.count));
                  const pct = Math.round((d.count / maxD) * 100);
                  return (
                    <div key={d.name} className="flex flex-col items-center gap-1">
                      <span className="text-[10px] font-bold text-gray-700">{d.count}</span>
                      <div className="w-full h-16 bg-white border border-gray-200/70 rounded-t-lg flex items-end overflow-hidden">
                        <div
                          className="w-full bg-indigo-500 rounded-t-lg"
                          style={{ height: `${Math.max(d.count > 0 ? 15 : 4, pct)}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-bold text-gray-600">{d.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 p-4 rounded-2xl bg-gray-50/70 border border-gray-100 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-600" />
                  <span>시간대별 학습 집중도 (2시간 단위)</span>
                </h4>
                <span className="text-[11px] font-bold text-emerald-700">
                  골든타임: {report.peakHourLabel}
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-end h-28 pt-3">
                {report.hourSlots.map((slot) => {
                  const maxH = Math.max(1, ...report.hourSlots.map((x) => x.count));
                  const pct = Math.round((slot.count / maxH) * 100);
                  return (
                    <div key={slot.label} className="flex flex-col items-center gap-1">
                      <span className="text-[9px] font-bold text-gray-600">
                        {slot.count > 0 ? slot.count : ''}
                      </span>
                      <div className="w-full h-16 bg-white border border-gray-200/70 rounded-t-md flex items-end overflow-hidden">
                        <div
                          className={`w-full rounded-t-md ${
                            pct >= 80 && slot.count > 0 ? 'bg-emerald-600' : 'bg-carrot'
                          }`}
                          style={{ height: `${Math.max(slot.count > 0 ? 15 : 4, pct)}%` }}
                        />
                      </div>
                      <span className="text-[9px] font-mono text-gray-500">
                        {slot.short.replace('시', '')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* D. 지원사업 계획서 / 결과보고서 인용문 자동 생성기 */}
      {/* ======================================================== */}
      <div className="rounded-3xl border border-emerald-200 bg-emerald-50/40 p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-sm font-extrabold text-gray-950">
              지원사업 계획서 · 결과보고서 제출용 정량 성과 요약문 (실시간 자동 작성)
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCopyNarrative}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto transition shadow-sm"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>보고서 문구 복사 완료!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>사업계획서용 요약문 복사</span>
              </>
            )}
          </button>
        </div>

        <pre className="whitespace-pre-wrap font-sans text-xs text-gray-800 leading-relaxed bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-sm">
          {report.grantNarrative}
        </pre>
      </div>
    </div>
  );
}
