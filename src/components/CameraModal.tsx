import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';

interface CameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
  onFallbackUpload: () => void;
}

export function CameraModal({ isOpen, onClose, onCapture, onFallbackUpload }: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setErrorMessage(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMessage('현재 브라우저 환경에서는 실시간 카메라 촬영을 지원하지 않습니다. 갤러리 이미지를 업로드해 주세요.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 1600 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setIsReady(true);
        }
      } catch {
        setErrorMessage('카메라 권한이 거부되었거나 연결된 카메라를 찾을 수 없습니다. 갤러리에서 이미지를 선택해 스캔할 수 있습니다.');
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (isOpen) {
      startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => stopStream();
  }, [isOpen, facingMode, startCamera, stopStream]);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !isReady) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1080;
    canvas.height = video.videoHeight || 1440;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopStream();
    onCapture(dataUrl);
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="카메라 의류 촬영"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-[#111113] text-white rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight">카메라 스캔</h2>
            <p className="text-xs text-zinc-400 mt-0.5">의류가 프레임 중앙에 들어오도록 촬영해 주세요</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="카메라 닫기"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative aspect-[3/4] max-h-[65vh] w-full bg-zinc-950 flex items-center justify-center overflow-hidden">
          {errorMessage ? (
            <div className="px-8 text-center space-y-4">
              <p className="text-sm text-zinc-300 leading-relaxed">{errorMessage}</p>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                  onFallbackUpload();
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-white text-[#111113] text-sm font-semibold rounded-lg hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>갤러리에서 이미지 선택</span>
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* Clean viewfinder corner brackets */}
              <div className="pointer-events-none absolute inset-8 sm:inset-12">
                <span className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/85" />
                <span className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/85" />
                <span className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/85" />
                <span className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/85" />
              </div>
              {!isReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70">
                  <span className="text-xs text-zinc-300">카메라를 준비하고 있습니다...</span>
                </div>
              )}
            </>
          )}
        </div>

        {!errorMessage && (
          <div className="px-5 py-4 flex items-center justify-between gap-4 border-t border-zinc-800 bg-[#111113]">
            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs font-medium text-zinc-300 hover:text-white border border-zinc-700 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>카메라 전환</span>
            </button>

            <button
              type="button"
              onClick={handleSnap}
              disabled={!isReady}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] bg-white text-[#111113] disabled:opacity-40 text-sm font-semibold rounded-lg hover:bg-zinc-200 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>촬영 및 의류 인식</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
