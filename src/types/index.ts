// 회원 등급 타입 정의
export type MemberRole = 'admin' | 'vip' | 'regular' | 'guest';

// 회원 승인 상태
export type MemberStatus = 'pending' | 'approved' | 'rejected' | 'blocked';

// 회원 인터페이스
export interface MemberUser {
  id: string;
  name: string; // 성명 (로그인 아이디로 사용)
  phoneNumber: string; // 연락처 (로그인 비밀번호로 사용)
  birthDate: string; // 생년월일 (YYYY-MM-DD or 6/8자리)
  job: string; // 직업
  email: string; // 이메일
  carrotNickname?: string; // 당근 닉네임 (선택)
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
  note?: string; // 모임장 메모
  rejectionReason?: string; // 반려/거절 사유
}

// 강의 자료 및 파일 인터페이스
export interface LectureMaterial {
  id: string;
  name: string;
  fileSize?: string;
  driveFileId?: string; // 구글 드라이브 파일 ID
  fileUrl?: string; // 구글 드라이브 다운로드/뷰 링크
  minDownloadRole: MemberRole; // 다운로드 가능한 최소 등급 (guest, regular, vip, admin)
}

// 강의/콘텐츠 인터페이스
export interface Lecture {
  id: string;
  title: string;
  description: string;
  category: string; // 예: "프롬프트 엔지니어링", "업무 자동화", "영상/이미지 AI", "바이브코딩" 등
  minViewRole: MemberRole; // 시청 가능한 최소 등급
  minDownloadRole: MemberRole; // 자료 다운로드 최소 등급
  videoUrl?: string; // 구글 드라이브 동영상 링크 or ID
  videoUrls?: string[]; // 최대 3개까지 추가 가능한 동영상 링크 or ID 목록
  driveFileId?: string; // 구글 드라이브 비디오 파일 ID
  duration?: string; // 예: "45분"
  materials: LectureMaterial[]; // 첨부 강의자료 목록
  createdAt: string;
  thumbnailUrl?: string;
  isPublished: boolean;
  maxAttendees?: number; // 입장 가능한 최대 회원 수 (0 또는 미설정 시 무제한)
  startTime?: string; // 강의 시작 시간 (예: "19:30" 또는 "2026-10-12 19:30")
}

// 댓글 인터페이스
export interface Comment {
  id: string;
  lectureId: string;
  authorId: string;
  authorName: string;
  authorRole: MemberRole;
  carrotNickname: string;
  content: string;
  createdAt: string;
}

// 강의 후기 및 평점 인터페이스
export interface LectureReview {
  id: string;
  lectureId: string;
  authorId: string;
  authorName: string;
  authorRole: MemberRole;
  carrotNickname?: string;
  rating: number; // 1 ~ 5점
  content: string; // 후기 내용
  createdAt: string;
}

// Dr. J에게 질문하기 인터페이스
export interface DrJQuestion {
  id: string;
  userName: string;
  phoneNumber: string;
  email: string;
  title: string;
  content: string;
  createdAt: string;
  isAnswered?: boolean;
}

// 승인형 실시간 채팅 메시지 인터페이스
export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: MemberRole;
  carrotNickname: string;
  content: string;
  createdAt: string;
  isNotice?: boolean; // 관리자 공지 여부
  isApproved?: boolean; // 채팅 승인 여부 (스팸 방지)
}

// 등급별 권한 레벨 수치화
export const ROLE_HIERARCHY: Record<MemberRole, number> = {
  admin: 4,
  vip: 3,
  regular: 2,
  guest: 1,
};

// 등급 한글 레이블
export const ROLE_LABELS: Record<MemberRole, { name: string; badgeClass: string }> = {
  admin: { name: '관리자', badgeClass: 'bg-black text-white font-medium' },
  vip: { name: 'VIP 회원', badgeClass: 'bg-carrot text-white font-medium' },
  regular: { name: '정회원', badgeClass: 'bg-gray-100 text-gray-800 border border-gray-300 font-medium' },
  guest: { name: '대기/준회원', badgeClass: 'bg-gray-50 text-gray-500 border border-gray-200' },
};

// 강의 출석부 세션 인터페이스
export interface AttendanceSession {
  id: string;
  title: string; // 예: "4월 1회차 실시간 AI 강의 출석 체크"
  startedAt: string;
  isActive: boolean;
  code?: string; // 출석 확인 번호(선택)
  lectureId?: string; // 대상 강의 ID
}

// 개별 회원 출석 기록 인터페이스
export interface AttendanceRecord {
  id: string;
  sessionId: string;
  userId: string;
  userName: string;
  phoneNumber: string;
  role: MemberRole;
  status: 'present' | 'absent' | 'late'; // 출석, 결석, 지각
  checkedAt: string;
  isSelfChecked: boolean; // 회원이 직접 푸시를 눌러 체크했는지 여부
}

// 구글 스프레드시트 [회원 로그인 현황] 항목 인터페이스
export interface MemberLoginLog {
  id?: string;
  userName: string; // 회원명
  loginAt: string; // 접속일 (시간 포함: YYYY-MM-DD HH:mm:ss)
  roomStatus: string; // 강의실 입장 현황 (시간 및 강의명)
  downloadStatus: string; // 자료 다운로드 현황 (시간 및 자료명)
}

// 세분화된 구글 시트 실시간 활동 이벤트 유형
export type SheetEventCategory =
  | 'login'
  | 'room_entry'
  | 'attendance'
  | 'download'
  | 'review'
  | 'question'
  | 'comment'
  | 'chat';

// 구글 시트 다중 탭 통합 모니터링 번들 인터페이스 (교육 지원사업 증빙 및 실시간 세분화 모니터링용)
export interface SheetMonitoringBundle {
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
  syncedAt: string;
}

// 맞춤형 실시간 푸시 알림 타입 (전체 / 등급별 / 회원별 발송, 맞춤 본문, URL, 강의실 초대 지원)
export type PushKind = 'attendance' | 'room_invite' | 'custom_notice';
export type PushTargetType = 'all' | 'roles' | 'members';

export interface PushRecipientRef {
  id?: string;
  name: string;
  phoneNumber?: string;
  phoneLast4?: string;
}

export interface CustomPushMessage {
  id: string;
  kind: PushKind;
  title: string;
  message: string;
  targetType: PushTargetType;
  targetRoles?: MemberRole[];
  targetMembers?: PushRecipientRef[];
  linkUrl?: string;
  linkLabel?: string;
  inviteLectureId?: string;
  inviteLectureTitle?: string;
  includeAttendanceCheck?: boolean;
  attendanceSessionId?: string;
  createdAt: string;
  isActive: boolean;
  senderName?: string;
}
