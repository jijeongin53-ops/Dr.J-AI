'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  CustomPushMessage,
  MemberRole,
  MemberUser,
  PushKind,
  PushTargetType,
  ROLE_LABELS,
} from '@/types';
import {
  Send,
  Users,
  Crown,
  UserCheck,
  Link2,
  DoorOpen,
  CalendarCheck2,
  Megaphone,
  StopCircle,
  Search,
  X,
  Check,
  Loader2,
  Radio,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

export interface PushComposerPreset {
  nonce: number;
  kind?: PushKind;
  targetType?: PushTargetType;
  targetMember?: MemberUser;
  inviteLecture?: {
    lectureId: string;
    title: string;
  };
}

interface RoomOption {
  lectureId: string;
  title: string;
  category: string;
  activeCount?: number;
  maxAttendees?: number;
}

interface AdminPushComposerProps {
  currentUser: MemberUser | null;
  allUsers: MemberUser[];
  rooms: RoomOption[];
  preset?: PushComposerPreset | null;
  onSentOrStopped?: () => void;
}

export function AdminPushComposer({
  currentUser,
  allUsers,
  rooms,
  preset,
  onSentOrStopped,
}: AdminPushComposerProps) {
  // 푸시 목적: 출석 체크 | 강의실 초대 | 맞춤 공지 & URL
  const [kind, setKind] = useState<PushKind>('attendance');
  // 타겟 유형: 전체 회원 | 등급별 | 특정 회원별
  const [targetType, setTargetType] = useState<PushTargetType>('all');
  const [selectedRoles, setSelectedRoles] = useState<MemberRole[]>(['vip', 'regular']);
  const [selectedMembers, setSelectedMembers] = useState<MemberUser[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState<'all' | MemberRole>('all');

  // 작성 콘텐츠 상태
  const [title, setTitle] = useState('실시간 AI 강의 출석 체크');
  const [message, setMessage] = useState('');
  const [inviteLectureId, setInviteLectureId] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [includeAttendanceCheck, setIncludeAttendanceCheck] = useState(true);

  // 발송 상태 및 활성 푸시 목록
  const [sending, setSending] = useState(false);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [activePushes, setActivePushes] = useState<CustomPushMessage[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const fetchAdminPushes = async () => {
    try {
      const res = await fetch('/api/push?mode=admin', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.activePushes)) {
        setActivePushes(data.activePushes);
      }
    } catch (_) {}
  };

  useEffect(() => {
    fetchAdminPushes();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchAdminPushes();
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // 외부(강의 카드 '초대 푸시' 버튼 또는 회원 명부 '개별 푸시' 버튼)에서 전달된 프리셋 반영
  useEffect(() => {
    if (!preset) return;
    if (preset.kind) {
      handleSwitchKind(preset.kind, preset.inviteLecture);
    }
    if (preset.inviteLecture) {
      setInviteLectureId(preset.inviteLecture.lectureId);
      setTitle(`[강의실 초대] ${preset.inviteLecture.title}`);
      setMessage(
        `지금 '${preset.inviteLecture.title}' 강의가 진행 중입니다! 아래 입장 버튼을 눌러 강의실로 바로 들어오세요.`
      );
    }
    if (preset.targetType) {
      setTargetType(preset.targetType);
    }
    if (preset.targetMember) {
      setTargetType('members');
      setSelectedMembers((prev) => {
        const exists = prev.some(
          (m) =>
            m.id === preset.targetMember!.id ||
            (m.name === preset.targetMember!.name &&
              m.phoneNumber === preset.targetMember!.phoneNumber)
        );
        return exists ? prev : [...prev, preset.targetMember!];
      });
    }
  }, [preset]);

  // 푸시 목적 탭 변경 시 추천 기본값 세팅
  const handleSwitchKind = (
    nextKind: PushKind,
    overrideLecture?: { lectureId: string; title: string }
  ) => {
    setKind(nextKind);
    if (nextKind === 'attendance') {
      setIncludeAttendanceCheck(true);
      if (!title || title.startsWith('[강의실 초대]') || title.startsWith('[공지]')) {
        setTitle('실시간 AI 강의 출석 체크');
      }
    } else if (nextKind === 'room_invite') {
      setIncludeAttendanceCheck(false);
      const firstRoom = overrideLecture || rooms[0];
      if (firstRoom && !inviteLectureId) {
        setInviteLectureId(firstRoom.lectureId);
        setTitle(`[강의실 초대] ${firstRoom.title}`);
        if (!message) {
          setMessage(
            `지금 '${firstRoom.title}' 강의실이 열렸습니다. 아래 버튼을 클릭하면 즉시 입장됩니다.`
          );
        }
      } else if (!title || title === '실시간 AI 강의 출석 체크') {
        setTitle('[강의실 초대] 지금 실시간 강의실로 입장해 주세요!');
      }
    } else if (nextKind === 'custom_notice') {
      setIncludeAttendanceCheck(false);
      if (title === '실시간 AI 강의 출석 체크' || title.startsWith('[강의실 초대]')) {
        setTitle('[공지] Dr. J 모임 실시간 안내');
      }
    }
  };

  // 초대 강의 변경 시 제목/메시지 자동 보조
  const handleSelectInviteLecture = (lecId: string) => {
    setInviteLectureId(lecId);
    const found = rooms.find((r) => r.lectureId === lecId);
    if (found && kind === 'room_invite') {
      setTitle(`[강의실 초대] ${found.title}`);
      if (!message || message.includes('강의실이 열렸습니다') || message.includes('강의가 진행 중입니다')) {
        setMessage(
          `지금 '${found.title}' 강의실이 열렸습니다. 아래 버튼을 클릭하면 즉시 입장됩니다.`
        );
      }
    }
  };

  // 등급 토글
  const toggleRole = (role: MemberRole) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  // 개별 회원 선택 토글
  const toggleMember = (user: MemberUser) => {
    setSelectedMembers((prev) => {
      const exists = prev.some(
        (m) => m.id === user.id || (m.name === user.name && m.phoneNumber === user.phoneNumber)
      );
      if (exists) {
        return prev.filter(
          (m) => !(m.id === user.id || (m.name === user.name && m.phoneNumber === user.phoneNumber))
        );
      }
      return [...prev, user];
    });
  };

  // 등급별 인원수 집계
  const roleCounts = useMemo(() => {
    return {
      vip: allUsers.filter((u) => u.role === 'vip').length,
      regular: allUsers.filter((u) => u.role === 'regular').length,
      guest: allUsers.filter((u) => u.role === 'guest').length,
      admin: allUsers.filter((u) => u.role === 'admin').length,
    };
  }, [allUsers]);

  // 현재 타겟 예상 수신 인원수 계산
  const estimatedRecipientCount = useMemo(() => {
    if (targetType === 'all') return allUsers.length;
    if (targetType === 'roles') {
      return allUsers.filter((u) => selectedRoles.includes(u.role)).length;
    }
    return selectedMembers.length;
  }, [targetType, allUsers, selectedRoles, selectedMembers]);

  // 회원 검색 필터링 목록
  const filteredUsers = useMemo(() => {
    const q = memberSearch.toLowerCase().trim();
    return allUsers.filter((u) => {
      if (memberRoleFilter !== 'all' && u.role !== memberRoleFilter) return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q) ||
        (u.job || '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, memberSearch, memberRoleFilter]);

  // 푸시 발송 실행
  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      alert('푸시 제목을 입력해 주세요.');
      return;
    }
    if (kind === 'room_invite' && !inviteLectureId && !linkUrl.trim()) {
      alert('초대할 강의실을 선택하거나 이동할 URL을 입력해 주세요.');
      return;
    }
    if (targetType === 'roles' && selectedRoles.length === 0) {
      alert('발송할 등급을 1개 이상 선택해 주세요.');
      return;
    }
    if (targetType === 'members' && selectedMembers.length === 0) {
      alert('발송할 회원을 1명 이상 선택해 주세요.');
      return;
    }

    setSending(true);
    setFeedback(null);

    const selectedLectureObj = rooms.find((r) => r.lectureId === inviteLectureId);

    try {
      const res = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          kind,
          title: title.trim(),
          message: message.trim(),
          targetType,
          targetRoles: targetType === 'roles' ? selectedRoles : undefined,
          targetMembers:
            targetType === 'members'
              ? selectedMembers.map((m) => ({
                  id: m.id,
                  name: m.name,
                  phoneNumber: m.phoneNumber,
                }))
              : undefined,
          inviteLectureId: inviteLectureId || undefined,
          inviteLectureTitle: selectedLectureObj?.title || undefined,
          linkUrl: linkUrl.trim() || undefined,
          linkLabel: linkLabel.trim() || undefined,
          includeAttendanceCheck,
          senderName: currentUser?.name ? `${currentUser.name} 모임장` : 'Dr. J 모임장',
        }),
      });

      const data = await res.json();
      if (res.ok) {
        const targetDesc =
          targetType === 'all'
            ? `전체 회원(${allUsers.length}명)`
            : targetType === 'roles'
            ? `선택 등급(${estimatedRecipientCount}명)`
            : `선택 회원(${selectedMembers.length}명)`;

        setFeedback({
          ok: true,
          text: `✅ ${targetDesc}에게 실시간 푸시가 발송되었습니다!`,
        });
        await fetchAdminPushes();
        onSentOrStopped?.();
        setTimeout(() => setFeedback(null), 5000);
      } else {
        setFeedback({
          ok: false,
          text: data.error || '푸시 발송에 실패했습니다.',
        });
      }
    } catch (_) {
      setFeedback({
        ok: false,
        text: '네트워크 통신 오류가 발생했습니다.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleStopPush = async (pushId: string) => {
    setStoppingId(pushId);
    try {
      const res = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop', pushId }),
      });
      if (res.ok) {
        await fetchAdminPushes();
        onSentOrStopped?.();
      }
    } catch (_) {
    } finally {
      setStoppingId(null);
    }
  };

  const handleStopAll = async () => {
    if (!confirm('현재 발송 중인 모든 푸시 알림을 마감하시겠습니까?')) return;
    setStoppingId('ALL');
    try {
      const res = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stopAll' }),
      });
      if (res.ok) {
        await fetchAdminPushes();
        onSentOrStopped?.();
      }
    } catch (_) {
    } finally {
      setStoppingId(null);
    }
  };

  const formatTargetBadge = (p: CustomPushMessage) => {
    if (p.targetType === 'all') return '전체 회원';
    if (p.targetType === 'roles') {
      return (p.targetRoles || [])
        .map((r) => ROLE_LABELS[r]?.name || r)
        .join(' · ');
    }
    const list = p.targetMembers || [];
    if (list.length === 0) return '개별 회원';
    if (list.length <= 2) return list.map((m) => `${m.name}님`).join(', ');
    return `${list[0].name}님 외 ${list.length - 1}명`;
  };

  return (
    <div id="admin-push-composer" className="space-y-4 pt-1">
      {/* 현재 진행 중인 활성 푸시 배너 리스트 */}
      {activePushes.length > 0 && (
        <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-carrot animate-ping" />
              <span className="text-xs font-extrabold text-gray-950">
                현재 실시간 발송 중인 푸시 ({activePushes.length}건)
              </span>
            </div>
            {activePushes.length > 1 && (
              <button
                type="button"
                onClick={handleStopAll}
                disabled={stoppingId === 'ALL'}
                className="px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-black text-white text-[11px] font-bold transition"
              >
                전체 일괄 마감
              </button>
            )}
          </div>

          <div className="space-y-2">
            {activePushes.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl bg-white border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-sm"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                        p.kind === 'room_invite'
                          ? 'bg-purple-100 text-purple-700'
                          : p.kind === 'custom_notice'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-blue-100 text-carrot'
                      }`}
                    >
                      {p.kind === 'room_invite'
                        ? '🏫 강의실 초대'
                        : p.kind === 'custom_notice'
                        ? '📢 공지·링크'
                        : '✋ 출석 푸시'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-900 text-white text-[10px] font-bold">
                      대상: {formatTargetBadge(p)}
                    </span>
                    {p.linkUrl && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-mono truncate max-w-[200px]">
                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                        {p.linkUrl}
                      </span>
                    )}
                    <span className="text-[10px] text-gray-400 font-mono">{p.createdAt}</span>
                  </div>
                  <p className="text-xs font-extrabold text-gray-950 truncate">{p.title}</p>
                  {p.message && (
                    <p className="text-[11px] text-gray-600 line-clamp-1">{p.message}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleStopPush(p.id)}
                  disabled={stoppingId === p.id}
                  className="px-3 py-1.5 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shrink-0 self-start sm:self-center"
                >
                  <StopCircle className="w-3.5 h-3.5 text-red-400" />
                  <span>{stoppingId === p.id ? '종료 중...' : '푸시 마감'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 맞춤형 푸시 작성 및 타겟팅 폼 */}
      <form
        onSubmit={handleSendPush}
        className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 border border-gray-200/90 space-y-4"
      >
        {/* 1단계: 푸시 유형(목적) & 수신 대상(전체 / 등급별 / 회원별) 선택 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* 푸시 목적 선택 */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold text-gray-700 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-carrot" />
              <span>1. 푸시 종류 선택</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleSwitchKind('attendance')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  kind === 'attendance'
                    ? 'bg-carrot text-white border-carrot shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">출석 푸시</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchKind('room_invite')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  kind === 'room_invite'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">강의실 초대</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchKind('custom_notice')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  kind === 'custom_notice'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">공지 · URL</span>
              </button>
            </div>
          </div>

          {/* 수신 대상 선택 */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold text-gray-700 flex items-center justify-between">
              <span>2. 수신 대상 타겟팅</span>
              <span className="text-carrot font-bold">
                예상 수신: {estimatedRecipientCount}명
              </span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setTargetType('all')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  targetType === 'all'
                    ? 'bg-gray-950 text-white border-gray-950 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">전체 ({allUsers.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetType('roles')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  targetType === 'roles'
                    ? 'bg-gray-950 text-white border-gray-950 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">등급별 발송</span>
              </button>

              <button
                type="button"
                onClick={() => setTargetType('members')}
                className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                  targetType === 'members'
                    ? 'bg-gray-950 text-white border-gray-950 shadow-sm'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  회원별 ({selectedMembers.length})
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* [타겟 세부 설정 A]: 등급별 다중 선택 패널 */}
        {targetType === 'roles' && (
          <div className="p-3.5 rounded-xl bg-white border border-gray-200 space-y-2 animate-fadeIn">
            <p className="text-[11px] font-bold text-gray-700">
              푸시를 받을 회원 등급을 선택하세요 (복수 선택 가능)
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { role: 'vip', label: 'VIP 회원', count: roleCounts.vip },
                  { role: 'regular', label: '정회원', count: roleCounts.regular },
                  { role: 'guest', label: '준회원 / 대기', count: roleCounts.guest },
                  { role: 'admin', label: '관리자', count: roleCounts.admin },
                ] as Array<{ role: MemberRole; label: string; count: number }>
              ).map((item) => {
                const checked = selectedRoles.includes(item.role);
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => toggleRole(item.role)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition ${
                      checked
                        ? 'bg-blue-50 border-carrot text-carrot shadow-sm'
                        : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center text-[10px] ${
                        checked ? 'bg-carrot text-white' : 'bg-white border border-gray-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span>{item.label}</span>
                    <span className="text-[10px] opacity-80">({item.count}명)</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* [타겟 세부 설정 B]: 회원별 검색 및 체크 선택 패널 */}
        {targetType === 'members' && (
          <div className="p-3.5 rounded-xl bg-white border border-gray-200 space-y-3 animate-fadeIn">
            {/* 선택된 회원 칩 */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-bold text-gray-700">
                선택된 수신 회원 ({selectedMembers.length}명)
              </span>
              {selectedMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedMembers([])}
                  className="text-[11px] text-red-500 hover:underline font-semibold"
                >
                  선택 전체 해제
                </button>
              )}
            </div>

            {selectedMembers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedMembers.map((m) => (
                  <span
                    key={`${m.id}_${m.name}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-900 text-white text-[11px] font-bold"
                  >
                    <span>{m.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleMember(m)}
                      className="hover:text-red-300 transition"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* 검색 및 등급 필터 */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="회원 성명, 연락처, 직업으로 검색..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-carrot"
                />
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: '전체' },
                    { id: 'vip', label: 'VIP' },
                    { id: 'regular', label: '정회원' },
                    { id: 'guest', label: '준회원' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemberRoleFilter(f.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      memberRoleFilter === f.id
                        ? 'bg-carrot text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 회원 선택 그리드 리스트 */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {filteredUsers.map((u) => {
                const isSelected = selectedMembers.some(
                  (m) => m.id === u.id || (m.name === u.name && m.phoneNumber === u.phoneNumber)
                );
                const last4 = (u.phoneNumber || '').replace(/\D/g, '').slice(-4);
                return (
                  <button
                    key={`${u.id}_${u.phoneNumber}`}
                    type="button"
                    onClick={() => toggleMember(u)}
                    className={`p-2 rounded-xl border text-left text-xs flex items-center justify-between gap-1.5 transition ${
                      isSelected
                        ? 'bg-blue-50 border-carrot text-gray-950 font-bold'
                        : 'bg-gray-50/70 border-gray-200/80 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{u.name}</p>
                      <p className="text-[10px] text-gray-400 truncate">
                        {ROLE_LABELS[u.role]?.name || u.role} · {last4 || '-'}
                      </p>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-carrot text-white' : 'bg-white border border-gray-300'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2단계: 강의실 초대 선택 (강의실 초대 모드이거나 강의 연결을 원할 때) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 space-y-1">
            <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1">
              <DoorOpen className="w-3.5 h-3.5 text-purple-600" />
              <span>
                {kind === 'room_invite' ? '초대할 강의실 선택 *' : '강의실 초대 링크 연결 (선택)'}
              </span>
            </label>
            <select
              value={inviteLectureId}
              onChange={(e) => handleSelectInviteLecture(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs bg-white focus:outline-none ${
                kind === 'room_invite'
                  ? 'border-purple-300 focus:ring-2 focus:ring-purple-500 font-bold text-gray-950'
                  : 'border-gray-200 focus:border-carrot text-gray-800'
              }`}
            >
              <option value="">
                {kind === 'room_invite'
                  ? '— 초대할 강의실을 선택하세요 —'
                  : '강의실 연결 안 함 (선택 시 강의실 바로가기 버튼 추가)'}
              </option>
              {rooms.map((rm) => (
                <option key={rm.lectureId} value={rm.lectureId}>
                  [{rm.category}] {rm.title} (입장 {rm.activeCount || 0}명)
                </option>
              ))}
            </select>
          </div>

          {/* 이동 URL 및 버튼명 입력 */}
          <div className="lg:col-span-4 space-y-1">
            <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>첨부 URL (줌 · 유튜브 · 설문 · 자료 링크 등)</span>
            </label>
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="예: https://zoom.us/j/... 또는 /chat"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-carrot font-mono"
            />
          </div>

          <div className="lg:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1">
              <ExternalLink className="w-3.5 h-3.5 text-gray-500" />
              <span>버튼 표시 문구 (선택)</span>
            </label>
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder={
                inviteLectureId ? '예: 강의실 바로 입장하기' : '예: 줌 라이브 참여하기'
              }
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-carrot"
            />
          </div>
        </div>

        {/* 3단계: 푸시 제목 & 상세 메시지 직접 작성 */}
        <div className="space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-[11px] font-bold text-gray-700">
                푸시 제목 직접 작성 *
              </label>
              {/* 빠른 문구 템플릿 칩 */}
              <div className="flex flex-wrap gap-1">
                {[
                  '실시간 AI 강의 출석 체크',
                  '잠시 후 라이브 강의가 시작됩니다!',
                  'VIP 전용 특별 자료 및 세미나 안내',
                ].map((presetTitle) => (
                  <button
                    key={presetTitle}
                    type="button"
                    onClick={() => setTitle(presetTitle)}
                    className="px-2 py-0.5 rounded-md bg-white border border-gray-200 hover:bg-gray-100 text-[10px] text-gray-600 transition"
                  >
                    {presetTitle}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="회원 화면에 굵게 표시될 푸시 알림 제목을 입력하세요..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-xs font-bold text-gray-950 focus:outline-none focus:ring-2 focus:ring-carrot"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-gray-700">
              푸시 상세 내용 작성 (선택 — 안내 문구, 준비물, 공지사항 등 자유 작성)
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="예: 오늘 저녁 7시 30분 실습 강의가 시작됩니다! 첨부된 링크를 열거나 강의실 입장 버튼을 눌러 참여해 주세요."
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:border-carrot resize-none"
            />
          </div>
        </div>

        {/* 하단 옵션 & 발송 실행 바 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAttendanceCheck}
              onChange={(e) => setIncludeAttendanceCheck(e.target.checked)}
              className="w-4 h-4 rounded text-carrot focus:ring-carrot"
            />
            <span>푸시 팝업에 [✋ 본인 출석 체크하기] 버튼 함께 포함</span>
          </label>

          <button
            type="submit"
            disabled={sending}
            className={`px-6 py-2.5 rounded-xl text-white font-extrabold text-xs flex items-center justify-center gap-2 transition shadow-md disabled:opacity-50 shrink-0 ${
              kind === 'room_invite'
                ? 'bg-purple-600 hover:bg-purple-700'
                : kind === 'custom_notice'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-carrot hover:bg-blue-600'
            }`}
          >
            {sending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>푸시 발송 중...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>
                  📢{' '}
                  {targetType === 'all'
                    ? `전체 회원(${allUsers.length}명)`
                    : targetType === 'roles'
                    ? `선택 등급(${estimatedRecipientCount}명)`
                    : `선택 회원(${selectedMembers.length}명)`}{' '}
                  실시간 푸시 발송
                </span>
              </>
            )}
          </button>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 animate-fadeIn ${
              feedback.ok
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-red-700'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}
      </form>
    </div>
  );
}
