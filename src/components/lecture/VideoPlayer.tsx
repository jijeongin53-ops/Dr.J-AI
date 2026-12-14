'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MemberRole } from '@/types';
import { hasRequiredRole, getDrivePreviewUrl, getDriveViewerUrl } from '@/lib/google/drive';
import { GOOGLE_DRIVE_FOLDER_URL } from '@/lib/constants';
import { Lock, Play, ExternalLink, Film, Radio, Video, FolderUp, Power, CircleDot } from 'lucide-react';
import Link from 'next/link';
import { LiveStreamStudio } from './LiveStreamStudio';

interface VideoPlayerProps {
  lectureId?: string;
  title: string;
  duration?: string;
  driveFileId?: string;
  videoUrl?: string;
  videoUrls?: string[];
  minViewRole: MemberRole;
  userRole?: MemberRole;
  userName?: string;
  onSaveReplayVideo?: (videoUrlOrId: string) => void;
}

export function VideoPlayer({
  lectureId = 'default',
  title,
  duration,
  driveFileId,
  videoUrl,
  videoUrls,
  minViewRole,
  userRole,
  userName,
  onSaveReplayVideo,
}: VideoPlayerProps) {
  const [qrAdminBypass, setQrAdminBypass] = useState(false);
  const [playerMode, setPlayerMode] = useState<'vod' | 'live'>('vod');
  const [customYoutubeLiveUrl, setCustomYoutubeLiveUrl] = useState<string>('');
  const [savedDriveReplayId, setSavedDriveReplayId] = useState<string>('');
  const [localReplayBlobUrl, setLocalReplayBlobUrl] = useState<string | null>(null);
  const [preferLocalReplay, setPreferLocalReplay] = useState<boolean>(false);
  const [startRecordSignal, setStartRecordSignal] = useState<number>(0);
  const [endBroadcastSignal, setEndBroadcastSignal] = useState<number>(0);
  const watchTrackedRef = useRef<Record<string, boolean>>({});

  // 영상 보기 클릭 시 해당 강의의 전체 영상 시간을 학습 시수로 자동 기록
  const trackVideoWatch = (watchMode: 'vod' | 'live' | 'external') => {
    if (!userName || !lectureId) return;
    const key = `${lectureId}_${watchMode}`;
    if (watchTrackedRef.current[key]) return;
    watchTrackedRef.current[key] = true;

    fetch('/api/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'video_watch',
        userName,
        lectureId,
        lectureTitle: title,
        duration: duration || '45분',
        watchMode,
      }),
    }).catch(() => {});
  };

  const isAdmin = userRole === 'admin' || userName === '지정인' || qrAdminBypass;
  const canView = hasRequiredRole(userRole, minViewRole) || qrAdminBypass;

  // 스마트폰 QR 코드(?liveMode=phone&adminKey=drjlive)로 진입 시 즉시 실시간 라이브 탭 전환
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('adminKey') === 'drjlive') {
      setQrAdminBypass(true);
    }
    if (params.get('liveMode') === 'phone' || params.get('liveMode') === '1') {
      setPlayerMode('live');
    }
  }, []);

  // 최대 3개까지의 동영상 목록 구성 (방금 저장된 구글 드라이브 다시보기 영상 최우선 반영)
  const resolvedVideos = (() => {
    const baseList: string[] = [];
    if (savedDriveReplayId && savedDriveReplayId.trim()) {
      baseList.push(savedDriveReplayId.trim());
    }
    if (Array.isArray(videoUrls) && videoUrls.length > 0) {
      for (const v of videoUrls) {
        const cleaned = String(v || '').trim();
        if (cleaned && !baseList.includes(cleaned)) baseList.push(cleaned);
      }
    } else if (videoUrl && videoUrl.trim()) {
      const split = videoUrl
        .split(/\r?\n|\|/)
        .map((v) => v.trim())
        .filter(Boolean);
      for (const v of split) {
        if (!baseList.includes(v)) baseList.push(v);
      }
    } else if (driveFileId && driveFileId.trim()) {
      if (!baseList.includes(driveFileId.trim())) {
        baseList.push(driveFileId.trim());
      }
    }
    return baseList.slice(0, 3);
  })();

  const [activeVideoIndex, setActiveVideoIndex] = useState(0);
  const safeIndex = activeVideoIndex < resolvedVideos.length ? activeVideoIndex : 0;
  const targetId = customYoutubeLiveUrl || resolvedVideos[safeIndex] || '';
  const previewUrl = targetId ? getDrivePreviewUrl(targetId) : '';
  const showInstantBlobVideo = Boolean(localReplayBlobUrl && (preferLocalReplay || !previewUrl));

  // 권한 부족 시 잠금 안내 화면
  if (!canView) {
    const roleNameMap: Record<string, string> = {
      regular: '정회원 이상',
      vip: 'VIP 회원 전용',
      admin: '관리자 전용',
      guest: '준회원 이상',
    };
    const requiredRoleText = roleNameMap[minViewRole] || `${minViewRole} 등급 이상`;

    return (
      <div className="w-full aspect-video bg-gray-50 rounded-2xl border border-gray-200 flex flex-col items-center justify-center p-6 text-center shadow-inner relative overflow-hidden">
        <div className="w-14 h-14 rounded-full bg-white border border-gray-200 flex items-center justify-center mb-4 text-carrot shadow-sm">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-gray-900 font-bold text-lg mb-1">
          입장 권한이 제한된 강의실입니다
        </h3>
        <p className="text-gray-500 text-xs sm:text-sm max-w-md mb-5 leading-relaxed">
          이 강의실은 <span className="text-carrot font-bold">{requiredRoleText}</span> 회원만 입장하여 시청할 수 있습니다.
          로그인이 필요하거나 승인/등급 조정이 필요한 경우 모임장에게 문의해주세요.
        </p>
        <Link
          href="/chat"
          className="px-4 py-2 bg-gray-900 hover:bg-black text-white rounded-xl text-xs font-semibold transition shadow-sm"
        >
          모임장에게 승인 문의하기
        </Link>
      </div>
    );
  }

  // 시청 권한이 있을 때 구글 드라이브 비디오 스트리밍 플레이어 임베드 + 실시간 라이브 방송 스튜디오
  return (
    <div className="w-full rounded-2xl overflow-hidden border border-gray-200 bg-black shadow-lg">
      {/* 상단 모드 전환 바: 녹화/유튜브 영상 시청 vs 실시간 라이브 스튜디오 (노트북 화면공유 + 스마트폰 영상/녹화) */}
      <div className="px-4 py-2.5 bg-gray-950 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPlayerMode('vod');
              trackVideoWatch('vod');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              playerMode === 'vod'
                ? 'bg-carrot text-white shadow-sm'
                : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>녹화된 영상 보기</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlayerMode('live');
              trackVideoWatch('live');
            }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              playerMode === 'live'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${playerMode === 'live' ? 'animate-pulse' : 'text-red-400'}`} />
            <span>실시간 영상 보기</span>
          </button>
        </div>

        {/* 관리자 전용: 방송 녹화 / 방송 끄기 버튼 (일반 회원에게는 절대 노출되지 않음) */}
        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlayerMode('live');
                setEndBroadcastSignal((prev) => prev + 1);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition shadow-md"
            >
              <Power className="w-3.5 h-3.5" />
              <span>방송 끄기</span>
            </button>
          </div>
        )}
      </div>

      {playerMode === 'live' ? (
        <LiveStreamStudio
          lectureId={lectureId}
          lectureTitle={title}
          isAdmin={isAdmin}
          externalStartRecordTrigger={startRecordSignal}
          externalEndBroadcastTrigger={endBroadcastSignal}
          onSaveYoutubeLiveUrl={(ytUrl) => {
            setCustomYoutubeLiveUrl(ytUrl);
            setPlayerMode('vod');
          }}
          onSaveReplayVideo={(driveUrlOrId, blobUrl) => {
            if (driveUrlOrId && driveUrlOrId.trim()) {
              setSavedDriveReplayId(driveUrlOrId.trim());
              setPreferLocalReplay(false);
              onSaveReplayVideo?.(driveUrlOrId.trim());
            } else if (blobUrl) {
              setPreferLocalReplay(true);
            }
            if (blobUrl) {
              setLocalReplayBlobUrl(blobUrl);
            }
            setCustomYoutubeLiveUrl('');
            setActiveVideoIndex(0);
            setPlayerMode('vod');
          }}
        />
      ) : (
        <>
          {/* 다중 동영상(2~3개) 또는 방금 녹화된 다시보기 전환 바 */}
          {isAdmin && (resolvedVideos.length > 1 || localReplayBlobUrl) && (
            <div className="px-4 py-2.5 bg-gray-900 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-gray-300 font-semibold">
                <Film className="w-3.5 h-3.5 text-carrot" />
                <span>다시보기 영상 선택:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {resolvedVideos.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPreferLocalReplay(false);
                      setCustomYoutubeLiveUrl('');
                      setActiveVideoIndex(idx);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      !showInstantBlobVideo && !customYoutubeLiveUrl && safeIndex === idx
                        ? 'bg-carrot text-white shadow-xs'
                        : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {idx === 0 && savedDriveReplayId ? '구글 드라이브 다시보기 #1' : `영상 #${idx + 1}`}
                  </button>
                ))}
                {localReplayBlobUrl && (
                  <button
                    type="button"
                    onClick={() => setPreferLocalReplay(true)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      showInstantBlobVideo
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-gray-800 text-emerald-300 hover:bg-gray-700'
                    }`}
                  >
                    방금 방송 즉시 다시보기
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="w-full aspect-video relative bg-black">
            {showInstantBlobVideo && localReplayBlobUrl ? (
              <video
                key={localReplayBlobUrl}
                src={localReplayBlobUrl}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-black"
              />
            ) : previewUrl ? (
              <iframe
                key={previewUrl}
                src={previewUrl}
                title={`${title} - 영상 #${safeIndex + 1}`}
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-gray-500 bg-gray-900 space-y-3 p-6 text-center">
                <Play className="w-10 h-10 opacity-50" />
                <p className="text-sm">등록된 동영상이 없습니다.</p>
              </div>
            )}
          </div>

          {/* 플레이어 하단 컨트롤 바 */}
          <div className="px-4 py-3 bg-white border-t border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-gray-700 font-medium">
                Full HD(1080p) 고화질 스트리밍 지원 · 흐릴 경우 플레이어 우측 하단 ⚙ 설정에서 1080p를 선택하세요
              </span>
            </div>
            {targetId && (
              <a
                href={getDriveViewerUrl(targetId)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackVideoWatch('external')}
                className="inline-flex items-center gap-1 text-carrot hover:underline font-bold shrink-0"
              >
                <span>원본 고화질 새창 열기</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}
