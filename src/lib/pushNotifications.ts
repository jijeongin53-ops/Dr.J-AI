import {
  CustomPushMessage,
  MemberRole,
  MemberUser,
  PushKind,
  PushRecipientRef,
  PushTargetType,
} from '@/types';
import { saveRecordToSheetStore, fetchAllSheetStoreRows } from './google/sheets';
import { startAttendanceSession, stopAttendanceSession } from './attendance';
import { getKoreanNowString, getLast4PhoneDigits } from './formatters';

interface StoredPushEvent {
  eventId: string;
  type: 'create' | 'stop' | 'stop_all';
  timestamp: number;
  push?: CustomPushMessage;
  targetPushId?: string;
}

const inMemoryPushEvents: StoredPushEvent[] = [];
let cachedPushes: CustomPushMessage[] = [];
let lastPushSyncTime = 0;

// URL 정규화 헬퍼 (내부 경로 '/'는 그대로 유지, 도메인 형태 외부 URL은 https:// 자동 보정)
export function normalizePushUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

// 특정 회원이 해당 푸시의 수신 대상인지 판별
export function isUserTargetedByPush(
  push: CustomPushMessage,
  user: { id?: string; name?: string; phoneNumber?: string; role?: MemberRole }
): boolean {
  if (!push.isActive) return false;

  if (push.targetType === 'all') {
    return true;
  }

  if (push.targetType === 'roles') {
    if (!user.role || !push.targetRoles || push.targetRoles.length === 0) return false;
    return push.targetRoles.includes(user.role);
  }

  if (push.targetType === 'members') {
    const targets = push.targetMembers || [];
    if (targets.length === 0) return false;

    const uName = (user.name || '').trim();
    const uLast4 = getLast4PhoneDigits(user.phoneNumber || '');
    const uId = (user.id || '').trim();

    return targets.some((t) => {
      const tName = (t.name || '').trim();
      const tLast4 = (t.phoneLast4 || getLast4PhoneDigits(t.phoneNumber || '')).trim();
      const tId = (t.id || '').trim();

      if (uId && tId && !uId.startsWith('sheet_user_') && !tId.startsWith('sheet_user_') && uId === tId) {
        return true;
      }
      if (uName && tName && uName === tName) {
        if (uLast4 && tLast4 && uLast4.length === 4 && tLast4.length === 4) {
          return uLast4 === tLast4;
        }
        return true;
      }
      return false;
    });
  }

  return false;
}

// 구글 시트 브릿지 스토어와 메모리 이벤트 동기화
export async function syncPushesFromSheet(forceFresh = false): Promise<CustomPushMessage[]> {
  const now = Date.now();
  if (!forceFresh && lastPushSyncTime > 0 && now - lastPushSyncTime < 6000) {
    return cachedPushes;
  }

  try {
    const rows = await fetchAllSheetStoreRows(forceFresh);
    const eventMap = new Map<string, StoredPushEvent>();

    for (const r of rows) {
      if (r.tag === '__PUSH_EVENT__') {
        try {
          const ev = JSON.parse(r.jsonStr) as StoredPushEvent;
          if (ev && ev.eventId) {
            eventMap.set(ev.eventId, ev);
          }
        } catch (_) {}
      }
    }

    for (const mem of inMemoryPushEvents) {
      if (mem && mem.eventId && !eventMap.has(mem.eventId)) {
        eventMap.set(mem.eventId, mem);
      }
    }

    const sortedEvents = Array.from(eventMap.values()).sort(
      (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
    );

    const pushMap = new Map<string, CustomPushMessage>();

    for (const ev of sortedEvents) {
      if (ev.type === 'create' && ev.push) {
        pushMap.set(ev.push.id, { ...ev.push });
      } else if (ev.type === 'stop' && ev.targetPushId) {
        const existing = pushMap.get(ev.targetPushId);
        if (existing) {
          existing.isActive = false;
        }
      } else if (ev.type === 'stop_all') {
        pushMap.forEach((p) => {
          p.isActive = false;
        });
      }
    }

    // 최신 발송순 정렬 (최대 최근 30개 유지)
    cachedPushes = Array.from(pushMap.values())
      .sort((a, b) => b.id.localeCompare(a.id))
      .slice(0, 30);
    lastPushSyncTime = Date.now();
  } catch (_) {}

  return cachedPushes;
}

// 관리자: 맞춤형 푸시 발송 생성
export async function createCustomPush(input: {
  kind: PushKind;
  title: string;
  message?: string;
  targetType: PushTargetType;
  targetRoles?: MemberRole[];
  targetMembers?: PushRecipientRef[];
  linkUrl?: string;
  linkLabel?: string;
  inviteLectureId?: string;
  inviteLectureTitle?: string;
  includeAttendanceCheck?: boolean;
  senderName?: string;
}): Promise<CustomPushMessage> {
  await syncPushesFromSheet();

  const shouldIncludeAttendance =
    input.includeAttendanceCheck ?? input.kind === 'attendance';

  let linkedSessionId: string | undefined;
  if (shouldIncludeAttendance) {
    if (input.targetType === 'all') {
      // 전체 회원 출석 푸시인 경우 기본 출석 세션도 함께 시작하여 기존 출석 명부와 100% 연동
      const session = await startAttendanceSession(input.title.trim() || '실시간 AI 강의 출석 체크');
      linkedSessionId = session.id;
    } else {
      linkedSessionId = `att_target_${Date.now()}`;
    }
  }

  // 강의실 초대인 경우 기본 링크를 해당 강의실 URL로 자동 연결
  let resolvedUrl = normalizePushUrl(input.linkUrl);
  let resolvedLabel = (input.linkLabel || '').trim();
  if (input.inviteLectureId && !resolvedUrl) {
    resolvedUrl = `/lectures/${input.inviteLectureId}`;
  }
  if (!resolvedLabel) {
    if (input.kind === 'room_invite' || input.inviteLectureId) {
      resolvedLabel = input.inviteLectureTitle
        ? `[${input.inviteLectureTitle}] 강의실 입장하기`
        : '초대된 강의실 지금 입장하기';
    } else if (resolvedUrl) {
      resolvedLabel = '첨부 링크 바로 열기';
    }
  }

  const normalizedMembers: PushRecipientRef[] | undefined = input.targetMembers?.map((m) => ({
    id: m.id,
    name: m.name.trim(),
    phoneNumber: m.phoneNumber,
    phoneLast4: m.phoneLast4 || getLast4PhoneDigits(m.phoneNumber || ''),
  }));

  const newPush: CustomPushMessage = {
    id: `push_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: input.kind,
    title: input.title.trim(),
    message: (input.message || '').trim(),
    targetType: input.targetType,
    targetRoles: input.targetType === 'roles' ? input.targetRoles || [] : undefined,
    targetMembers: input.targetType === 'members' ? normalizedMembers || [] : undefined,
    linkUrl: resolvedUrl || undefined,
    linkLabel: resolvedLabel || undefined,
    inviteLectureId: input.inviteLectureId || undefined,
    inviteLectureTitle: input.inviteLectureTitle || undefined,
    includeAttendanceCheck: shouldIncludeAttendance,
    attendanceSessionId: linkedSessionId,
    createdAt: getKoreanNowString(),
    isActive: true,
    senderName: input.senderName || 'Dr. J 모임장',
  };

  const ev: StoredPushEvent = {
    eventId: `pev_create_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'create',
    timestamp: Date.now(),
    push: newPush,
  };

  inMemoryPushEvents.push(ev);
  cachedPushes = [newPush, ...cachedPushes];
  lastPushSyncTime = Date.now();

  await saveRecordToSheetStore(
    '__PUSH_EVENT__',
    newPush.kind,
    newPush.senderName || '관리자',
    ev,
    `[${newPush.targetType}] ${newPush.title}`
  );

  return newPush;
}

// 관리자: 특정 푸시 발송 종료 (마감)
export async function deactivateCustomPush(pushId: string): Promise<boolean> {
  const all = await syncPushesFromSheet();
  const found = all.find((p) => p.id === pushId);

  const ev: StoredPushEvent = {
    eventId: `pev_stop_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'stop',
    timestamp: Date.now(),
    targetPushId: pushId,
  };

  inMemoryPushEvents.push(ev);
  cachedPushes = cachedPushes.map((p) => (p.id === pushId ? { ...p, isActive: false } : p));
  lastPushSyncTime = Date.now();

  // 전체 출석 세션과 연결된 푸시였다면 전체 출석 세션도 함께 마감
  if (found && found.targetType === 'all' && found.includeAttendanceCheck) {
    await stopAttendanceSession().catch(() => {});
  }

  await saveRecordToSheetStore(
    '__PUSH_EVENT__',
    'stop',
    '관리자',
    ev,
    `stop:${pushId}`
  );

  return true;
}

// 관리자: 활성화된 모든 푸시 일괄 마감
export async function deactivateAllCustomPushes(): Promise<boolean> {
  await syncPushesFromSheet();

  const ev: StoredPushEvent = {
    eventId: `pev_stopall_${Date.now()}`,
    type: 'stop_all',
    timestamp: Date.now(),
  };

  inMemoryPushEvents.push(ev);
  cachedPushes = cachedPushes.map((p) => ({ ...p, isActive: false }));
  lastPushSyncTime = Date.now();

  await stopAttendanceSession().catch(() => {});

  await saveRecordToSheetStore(
    '__PUSH_EVENT__',
    'stop_all',
    '관리자',
    ev,
    'stop_all'
  );

  return true;
}

// 특정 회원에게 해당하는 활성 푸시 목록 조회
export async function getActivePushesForMember(user: {
  id?: string;
  name?: string;
  phoneNumber?: string;
  role?: MemberRole;
}): Promise<CustomPushMessage[]> {
  const all = await syncPushesFromSheet();
  return all.filter((p) => p.isActive && isUserTargetedByPush(p, user));
}

// 관리자용: 전체 활성 푸시 및 최근 발송 이력 조회
export async function getAdminPushList(forceFresh = false): Promise<{
  activePushes: CustomPushMessage[];
  recentHistory: CustomPushMessage[];
}> {
  const all = await syncPushesFromSheet(forceFresh);
  return {
    activePushes: all.filter((p) => p.isActive),
    recentHistory: all.slice(0, 15),
  };
}
