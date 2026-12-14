import { NextResponse } from 'next/server';
import {
  getUsers,
  getLectures,
  getRuntimeGasUrl,
  getSheetMonitoringBundle,
} from '@/lib/google/sheets';
import { syncAllRoomsFromSheet, getOrCreateRoom } from '@/lib/lectureRoom';
import { getSessionAttendanceRoster, getActiveAttendanceSessionAsync } from '@/lib/attendance';
import { getKoreanNowString } from '@/lib/formatters';

export const dynamic = 'force-dynamic';

// 연령대 변환 헬퍼
function resolveAgeGroup(birthDate?: string): string {
  if (!birthDate) return '미상';
  const digits = birthDate.replace(/\D/g, '');
  let year = 0;
  if (digits.length >= 8) year = parseInt(digits.slice(0, 4), 10);
  else if (digits.length >= 6) {
    const yy = parseInt(digits.slice(0, 2), 10);
    year = yy > 30 ? 1900 + yy : 2000 + yy;
  }
  if (!year || year < 1930 || year > 2022) return '미상';
  const age = new Date().getFullYear() - year;
  if (age < 30) return '20대 이하';
  if (age < 40) return '30대';
  if (age < 50) return '40대';
  if (age < 60) return '50대';
  return '60대+';
}

function classifyJob(job?: string): string {
  const raw = (job || '').trim();
  if (!raw || raw === '-') return '일반 시민·미기재';
  if (/대표|사업|자영업|소상공인|창업|CEO|원장|사장|운영/.test(raw)) return '소상공인·창업·사업자';
  if (/직장|회사|사무|공무원|교사|교직원|매니저|팀장|연구|엔지니어|개발/.test(raw)) return '재직자·직장인';
  if (/프리랜서|강사|컨설턴트|작가|디자이너|마케터|크리에이터|전문/.test(raw)) return '프리랜서·전문직';
  if (/학생|취준|구직|청년/.test(raw)) return '학생·구직자';
  return '일반 성인·기타';
}

function parseCellLines(cell?: string, fallbackTime?: string) {
  if (!cell || cell.trim() === '-' || !cell.trim()) return [];
  return cell
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== '-')
    .map((line) => {
      const tMatch = line.match(/^(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)/);
      const bMatch = line.match(/\[([^\]]+)\]/);
      return {
        timestamp: tMatch ? tMatch[1] : fallbackTime || '-',
        target: bMatch ? bMatch[1].trim() : line,
        rawLine: line,
      };
    });
}

/**
 * 관리자 센터 전체(출석 / 회원 / 모니터링 / 강의) 데이터를 구글 시트 각 탭에 자동 생성 및 일괄 저장
 */
export async function POST(request: Request) {
  try {
    let scope: 'all' | 'attendance' | 'members' | 'monitoring' = 'all';
    try {
      const body = await request.json();
      if (body?.scope) scope = body.scope;
    } catch (_) {}

    const gasUrl = getRuntimeGasUrl();
    if (!gasUrl) {
      return NextResponse.json(
        { error: 'Google Apps Script URL이 설정되지 않았습니다.' },
        { status: 400 }
      );
    }

    await syncAllRoomsFromSheet(true);
    const [users, lectures, activeSession, monitoringBundle] = await Promise.all([
      getUsers(),
      getLectures(),
      getActiveAttendanceSessionAsync(),
      getSheetMonitoringBundle(),
    ]);

    const nowStr = getKoreanNowString();
    const userMap = new Map(users.map((u) => [u.name.trim(), u]));
    const lectureMap = new Map(lectures.map((l) => [l.id, l]));
    const lectureTitleMap = new Map(lectures.map((l) => [l.title.trim(), l]));

    // 1. [강의별 출석현황] 탭 데이터 구성
    const lectureAttendanceGridRows = lectures.map((lec) => {
      const room = getOrCreateRoom(lec.id, lec.maxAttendees ?? 30);
      const checkedUsers = room.attendance?.checkedInUsers || [];
      const checkedNames = checkedUsers.map((u) => u.userName).join(', ') || '-';
      const cap = room.maxAttendees > 0 ? room.maxAttendees : 30;
      const rate = users.length > 0 ? Math.round((checkedUsers.length / users.length) * 100) : 0;

      return [
        lec.id,
        lec.title,
        lec.category,
        room.startTime || lec.startTime || '미지정',
        room.attendance?.isActive ? '출석 진행 중' : '출석 대기',
        room.attendance?.code || '-',
        checkedUsers.length,
        room.activeMembers.length,
        room.waitingMembers.length,
        room.maxAttendees === 0 ? '무제한' : cap,
        `${rate}%`,
        checkedNames,
        nowStr,
      ];
    });

    // 2. [출석부] 개별 회원 상세 출석 기록 구성 (강의별 출석 + 전체 세션 출석)
    const attendanceDetailRows: any[][] = [];
    const seenAtt = new Set<string>();

    lectures.forEach((lec) => {
      const room = getOrCreateRoom(lec.id, lec.maxAttendees ?? 30);
      (room.attendance?.checkedInUsers || []).forEach((cu) => {
        const key = `${lec.id}_${cu.userName}`;
        if (seenAtt.has(key)) return;
        seenAtt.add(key);
        attendanceDetailRows.push([
          cu.checkedAt || nowStr,
          lec.id,
          lec.title,
          cu.userName,
          cu.phoneNumber || '-',
          cu.role || 'regular',
          '출석 완료',
          '강의실 4자리 인증',
        ]);
      });
    });

    const rosterData = getSessionAttendanceRoster(activeSession?.id || 'default', users);
    rosterData.roster.forEach(({ user, record, isPresent }) => {
      if (isPresent && record) {
        const key = `${record.sessionId}_${user.name}`;
        if (seenAtt.has(key)) return;
        seenAtt.add(key);
        attendanceDetailRows.push([
          record.checkedAt || nowStr,
          record.sessionId,
          activeSession?.title || '전체 실시간 출석 체크',
          user.name,
          user.phoneNumber || '-',
          user.role,
          '출석 완료',
          record.isSelfChecked ? '푸시 직접 체크' : '관리자 수동 조정',
        ]);
      }
    });

    // 3. [모니터링 세분화 원장] 7종 이벤트 통합 데이터 구성
    const monitoringLedgerRows: any[][] = [];
    const roleKor: Record<string, string> = {
      admin: '관리자',
      vip: 'VIP 회원',
      regular: '정회원',
      guest: '준회원',
    };

    const getMeta = (name: string) => {
      const u = userMap.get((name || '').trim());
      return {
        role: u ? roleKor[u.role] || u.role : '일반회원',
        age: resolveAgeGroup(u?.birthDate),
        job: classifyJob(u?.job),
      };
    };

    monitoringBundle.logs.forEach((log) => {
      const m = getMeta(log.userName);
      if (log.loginAt && log.loginAt !== '-') {
        monitoringLedgerRows.push([
          log.loginAt,
          log.userName,
          m.role,
          m.age,
          m.job,
          '플랫폼 접속',
          '플랫폼 접속',
          'Dr. J 교육 플랫폼 로그인',
          `${log.loginAt} 접속 완료`,
          '-',
          '회원 로그인 현황',
        ]);
      }
      parseCellLines(log.roomStatus, log.loginAt).forEach((ent) => {
        const lec = lectureTitleMap.get(ent.target);
        monitoringLedgerRows.push([
          ent.timestamp,
          log.userName,
          m.role,
          m.age,
          m.job,
          '강의실 입장',
          lec?.category || '실시간 강의',
          ent.target,
          ent.rawLine,
          '-',
          '회원 로그인 현황',
        ]);
      });
      parseCellLines(log.downloadStatus, log.loginAt).forEach((dl) => {
        monitoringLedgerRows.push([
          dl.timestamp,
          log.userName,
          m.role,
          m.age,
          m.job,
          '교안 다운로드',
          '교육 교안·실습자료',
          dl.target,
          dl.rawLine,
          '-',
          '회원 로그인 현황',
        ]);
      });
    });

    attendanceDetailRows.forEach((row) => {
      const m = getMeta(row[3]);
      const lec = lectureMap.get(row[1]);
      monitoringLedgerRows.push([
        row[0],
        row[3],
        m.role,
        m.age,
        m.job,
        '실시간 출석 인증',
        lec?.category || '실시간 강의',
        row[2],
        `${row[7]} (${row[6]})`,
        '-',
        '출석부 / 강의실 세션',
      ]);
    });

    monitoringBundle.reviews.forEach((rev) => {
      const m = getMeta(rev.authorName);
      const lec = lectureMap.get(rev.lectureId);
      monitoringLedgerRows.push([
        rev.createdAt,
        rev.authorName,
        m.role,
        m.age,
        m.job,
        '수강 후기·만족도',
        lec?.category || '강의 후기',
        lec?.title || rev.lectureId,
        rev.content,
        rev.rating,
        'DrJ_질문함 (수강후기)',
      ]);
    });

    monitoringBundle.questions.forEach((q) => {
      const m = getMeta(q.userName);
      monitoringLedgerRows.push([
        q.createdAt,
        q.userName,
        m.role,
        m.age,
        m.job,
        '1:1 멘토링 질의',
        '1:1 학습 멘토링',
        q.title,
        q.content,
        '-',
        'DrJ_질문함',
      ]);
    });

    monitoringBundle.comments.forEach((c) => {
      const m = getMeta(c.authorName);
      const lec = lectureMap.get(c.lectureId);
      monitoringLedgerRows.push([
        c.createdAt,
        c.authorName,
        m.role,
        m.age,
        m.job,
        '강의 피드백 댓글',
        lec?.category || '강의 피드백',
        lec?.title || c.lectureId,
        c.content,
        '-',
        'DrJ_질문함 (학습댓글)',
      ]);
    });

    monitoringLedgerRows.sort((a, b) => String(b[0] || '').localeCompare(String(a[0] || '')));

    // 4. [교육지원사업 성과요약] 탭 KPI 행 구성
    const approvedCount = users.filter((u) => u.status === 'approved').length;
    const approvalRate = users.length > 0 ? Math.round((approvedCount / users.length) * 100) : 0;
    const totalMaterials = lectures.reduce((s, l) => s + (l.materials?.length || 0), 0);
    const avgRating =
      monitoringBundle.reviews.length > 0
        ? (
            monitoringBundle.reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) /
            monitoringBundle.reviews.length
          ).toFixed(2)
        : '집계중';

    const grantSummaryRows = [
      ['총 등록 학습자 수', users.length, '명', 'Users 시트 등록 기준', nowStr],
      ['정식 승인 학습자 수', approvedCount, '명', `승인 전환율 ${approvalRate}%`, nowStr],
      ['개설 교육과정 수', lectures.length, '개 과정', `실습 교안 ${totalMaterials}종 포함`, nowStr],
      ['실시간 출석 인증 건수', attendanceDetailRows.length, '건', '강의실 4자리 + 푸시 출석 통합', nowStr],
      ['세분화 모니터링 총 활동', monitoringLedgerRows.length, '건', '접속·입장·출석·자료·후기·질의·댓글', nowStr],
      ['수강생 강의 만족도 평균', avgRating, '점 (5점 만점)', `수강 후기 ${monitoringBundle.reviews.length}건 기준`, nowStr],
      ['1:1 멘토링 질의 & 댓글', monitoringBundle.questions.length + monitoringBundle.comments.length, '건', '학습 상호작용 실적', nowStr],
    ];

    // 5. GAS 웹 앱으로 일괄 동기화 전송
    const res = await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'syncAllAdminSheets',
        scope,
        data: {
          syncedAt: nowStr,
          users,
          lectures,
          lectureAttendanceGridRows,
          attendanceDetailRows,
          monitoringLedgerRows,
          grantSummaryRows,
        },
      }),
    });

    const gasJson = await res.json().catch(() => ({}));

    if (res.ok && gasJson.result === 'success') {
      return NextResponse.json({
        success: true,
        syncedAt: nowStr,
        counts: {
          users: users.length,
          lectures: lectures.length,
          attendanceGrid: lectureAttendanceGridRows.length,
          attendanceDetails: attendanceDetailRows.length,
          monitoringLedger: monitoringLedgerRows.length,
        },
        message:
          '구글 시트(Users, 동영상 업로드 현황, 강의별 출석현황, 출석부, 회원 로그인 현황, 모니터링 세분화 원장, 교육지원사업 성과요약) 동기화 완료!',
      });
    }

    return NextResponse.json(
      {
        success: false,
        needsGasUpdate: true,
        error:
          '현재 연결된 Google Apps Script 웹 앱이 구버전입니다. [구글 시트 연동] 탭에서 최신 스크립트를 복사해 [배포 > 새 배포]를 진행해 주세요.',
        gasResponse: gasJson,
      },
      { status: 200 }
    );
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || '구글 시트 일괄 동기화 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
