import { NextResponse } from 'next/server';
import {
  recordUserLogin,
  recordLectureRoomEntry,
  recordMaterialDownload,
  recordVideoWatch,
  getLoginLogs,
  getSheetMonitoringBundle,
} from '@/lib/google/sheets';

// [회원 로그인 현황 조회 API]
export async function GET() {
  try {
    const bundle = await getSheetMonitoringBundle();
    return NextResponse.json(bundle);
  } catch (error) {
    const logs = await getLoginLogs().catch(() => []);
    return NextResponse.json({ logs }, { status: 200 });
  }
}

// [회원 로그인, 강의실 입장, 자료 다운로드 현황 실시간 자동 기록 API]
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, userName, lectureId, lectureTitle, materialName, duration, watchMode } = body as {
      action: 'login' | 'room_entry' | 'download' | 'video_watch';
      userName: string;
      lectureId?: string;
      lectureTitle?: string;
      materialName?: string;
      duration?: string;
      watchMode?: string;
    };

    if (!userName || !userName.trim()) {
      return NextResponse.json({ error: '회원명이 필요합니다.' }, { status: 400 });
    }

    const cleanName = userName.trim();

    if (action === 'login') {
      await recordUserLogin(cleanName);
      return NextResponse.json({ success: true, message: `${cleanName} 회원 접속 현황이 기록되었습니다.` });
    }

    if (action === 'room_entry') {
      await recordLectureRoomEntry(cleanName, lectureTitle || '실시간 강의실');
      return NextResponse.json({ success: true, message: `${cleanName} 회원 강의실 입장 현황이 기록되었습니다.` });
    }

    if (action === 'download') {
      await recordMaterialDownload(cleanName, materialName || '강의 자료');
      return NextResponse.json({ success: true, message: `${cleanName} 회원 자료 다운로드 현황이 기록되었습니다.` });
    }

    if (action === 'video_watch') {
      await recordVideoWatch({
        userName: cleanName,
        lectureId: lectureId || 'default',
        lectureTitle: lectureTitle || '강의 영상',
        duration,
        watchMode,
      });
      return NextResponse.json({ success: true, message: `${cleanName} 회원 영상 시청(전체 시간 포함)이 기록되었습니다.` });
    }

    return NextResponse.json({ error: '유효하지 않은 활동 액션입니다.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: '현황 기록 중 서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
