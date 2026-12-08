import { NextResponse } from 'next/server';
import {
  createCustomPush,
  deactivateCustomPush,
  deactivateAllCustomPushes,
  getActivePushesForMember,
  getAdminPushList,
} from '@/lib/pushNotifications';
import { getActiveAttendanceSessionAsync } from '@/lib/attendance';
import { MemberRole, PushKind, PushTargetType, CustomPushMessage } from '@/types';

export const dynamic = 'force-dynamic';

// 실시간 푸시 조회 API (회원별 타겟 필터링 또는 관리자 전체 목록 조회)
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('mode') || 'member';

  if (mode === 'admin') {
    const data = await getAdminPushList(false);
    return NextResponse.json(data);
  }

  const userId = searchParams.get('userId') || undefined;
  const userName = searchParams.get('userName') || undefined;
  const userPhone = searchParams.get('userPhone') || undefined;
  const userRole = (searchParams.get('userRole') as MemberRole) || undefined;

  const [targetedPushes, legacyActiveSession] = await Promise.all([
    getActivePushesForMember({
      id: userId,
      name: userName,
      phoneNumber: userPhone,
      role: userRole,
    }),
    getActiveAttendanceSessionAsync(),
  ]);

  // 기존 단일 전체 출석 세션(legacyActiveSession)이 활성화되어 있는데 커스텀 푸시 목록에 없다면 호환 병합
  const merged: CustomPushMessage[] = [...targetedPushes];
  if (
    legacyActiveSession &&
    legacyActiveSession.isActive &&
    !merged.some(
      (p) =>
        p.attendanceSessionId === legacyActiveSession.id ||
        (p.kind === 'attendance' && p.title === legacyActiveSession.title)
    )
  ) {
    merged.push({
      id: `legacy_${legacyActiveSession.id}`,
      kind: 'attendance',
      title: legacyActiveSession.title,
      message: '모임장이 실시간 출석 체크를 시작했습니다. 아래 버튼을 눌러 직접 출석을 완료해 주세요.',
      targetType: 'all',
      includeAttendanceCheck: true,
      attendanceSessionId: legacyActiveSession.id,
      createdAt: legacyActiveSession.startedAt,
      isActive: true,
      senderName: 'Dr. J 모임장',
    });
  }

  return NextResponse.json({
    pushes: merged,
  });
}

// 관리자: 타겟 푸시 발송 / 개별 종료 / 일괄 종료 API
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action } = body;

    if (action === 'send') {
      const {
        kind = 'attendance',
        title,
        message,
        targetType = 'all',
        targetRoles,
        targetMembers,
        linkUrl,
        linkLabel,
        inviteLectureId,
        inviteLectureTitle,
        includeAttendanceCheck,
        senderName,
      } = body as {
        kind?: PushKind;
        title?: string;
        message?: string;
        targetType?: PushTargetType;
        targetRoles?: MemberRole[];
        targetMembers?: Array<{ id?: string; name: string; phoneNumber?: string }>;
        linkUrl?: string;
        linkLabel?: string;
        inviteLectureId?: string;
        inviteLectureTitle?: string;
        includeAttendanceCheck?: boolean;
        senderName?: string;
      };

      if (!title || !title.trim()) {
        return NextResponse.json({ error: '푸시 제목을 입력해 주세요.' }, { status: 400 });
      }
      if (targetType === 'roles' && (!targetRoles || targetRoles.length === 0)) {
        return NextResponse.json(
          { error: '푸시를 받을 회원 등급을 1개 이상 선택해 주세요.' },
          { status: 400 }
        );
      }
      if (targetType === 'members' && (!targetMembers || targetMembers.length === 0)) {
        return NextResponse.json(
          { error: '푸시를 받을 대상 회원을 1명 이상 선택해 주세요.' },
          { status: 400 }
        );
      }

      const created = await createCustomPush({
        kind,
        title,
        message,
        targetType,
        targetRoles,
        targetMembers,
        linkUrl,
        linkLabel,
        inviteLectureId,
        inviteLectureTitle,
        includeAttendanceCheck,
        senderName,
      });

      return NextResponse.json({
        success: true,
        push: created,
        message: '실시간 푸시가 성공적으로 발송되었습니다!',
      });
    }

    if (action === 'stop') {
      const { pushId } = body;
      if (!pushId) {
        return NextResponse.json({ error: '종료할 푸시 ID가 필요합니다.' }, { status: 400 });
      }
      await deactivateCustomPush(pushId);
      return NextResponse.json({
        success: true,
        message: '선택한 푸시 알림이 종료되었습니다.',
      });
    }

    if (action === 'stopAll') {
      await deactivateAllCustomPushes();
      return NextResponse.json({
        success: true,
        message: '진행 중인 모든 푸시 알림이 마감되었습니다.',
      });
    }

    return NextResponse.json({ error: '유효하지 않은 액션입니다.' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || '푸시 발송 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
