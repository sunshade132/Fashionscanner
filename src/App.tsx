import { useCallback, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Loader2,
  ScanLine,
  Upload,
} from 'lucide-react';
import { AnalysisResultView } from './components/AnalysisResultView';
import { CameraModal } from './components/CameraModal';
import { MyPageView } from './components/MyPageView';
import { RegionSelector } from './components/RegionSelector';
import { TopNav } from './components/TopNav';
import { TrendLensView } from './components/TrendLensView';
import { WardrobeView } from './components/WardrobeView';
import { CURATED_TREND_LOOKS } from './data/catalog';
import { useAppStorage } from './hooks/useAppStorage';
import type {
  Box2D,
  DetectedGarment,
  DetectResponse,
  FashionAnalysisResult,
  NavTab,
  ScanStage,
  TrendLook,
} from './types/fashion';
import {
  validateAnalysisResponse,
  validateDetectResponse,
} from './utils/geminiResponseValidator';
import {
  compressDataUrl,
  cropImageByBox2D,
  loadImageUrlAsDataUrl,
  validateAndPrepareFile,
} from './utils/imageUtils';

export default function App() {
  const {
    folders,
    savedItems,
    scanHistory,
    preferences,
    addHistoryRecord,
    removeHistoryRecord,
    clearHistory,
    saveToWardrobe,
    removeFromWardrobe,
    moveItemToFolder,
    createFolder,
    deleteFolder,
    updatePreferences,
  } = useAppStorage();

  const [activeTab, setActiveTab] = useState<NavTab>('lens');
  const [scanStage, setScanStage] = useState<ScanStage>('idle');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [sourceImageUrl, setSourceImageUrl] = useState<string>('');
  const [sourceMimeType, setSourceMimeType] = useState<string>('image/jpeg');
  const [croppedPreviewUrl, setCroppedPreviewUrl] = useState<string>('');
  const [detectedItems, setDetectedItems] = useState<DetectedGarment[]>([]);
  const [overallStyle, setOverallStyle] = useState<string>('');
  const [selectedBox, setSelectedBox] = useState<Box2D>([120, 180, 880, 820]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<FashionAnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRetryingSimilar, setIsRetryingSimilar] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const triggerFilePicker = useCallback(() => {
    setActiveTab('lens');
    fileInputRef.current?.click();
  }, []);

  const resetToHomeScanner = useCallback(() => {
    setActiveTab('lens');
    setScanStage('idle');
    setErrorMessage(null);
    setDetectedItems([]);
    setSelectedItemId(null);
    setSourceImageUrl('');
    setCroppedPreviewUrl('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const runGarmentDetection = useCallback(async (dataUrl: string, mimeType: string) => {
    setActiveTab('lens');
    setSourceImageUrl(dataUrl);
    setSourceMimeType(mimeType);
    setErrorMessage(null);
    setScanStage('detecting');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      const res = await fetch('/api/vision/detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
        }),
      });
      const rawData = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(rawData?.error || 'AI 의류 영역 인식 중 오류가 발생했습니다.');
      }

      const data = validateDetectResponse(rawData, 'client:vision/detect');

      if (!data.hasClothing || !data.items || data.items.length === 0) {
        setErrorMessage(
          data.message ||
            '등록한 사진에서 의류나 패션 아이템을 찾지 못했습니다. 의류가 선명하게 나온 다른 사진을 등록해 주세요.'
        );
        setScanStage('error');
        return;
      }

      setDetectedItems(data.items);
      setOverallStyle(data.overallStyle || '컨템포러리');
      setSelectedItemId(data.items[0].id);
      setSelectedBox(data.items[0].box2d);
      setScanStage('selecting');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : '이미지 분석 서버와 통신하지 못했습니다. 다시 시도해 주세요.'
      );
      setScanStage('error');
    }
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const prepared = await validateAndPrepareFile(file);
      await runGarmentDetection(prepared.dataUrl, prepared.mimeType);
    } catch (err) {
      setActiveTab('lens');
      setSourceImageUrl('');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : '이미지를 정상적으로 등록하지 못했습니다. 다른 파일로 다시 시도해 주세요.'
      );
      setScanStage('error');
    }
  };

  const handleDropFile = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const prepared = await validateAndPrepareFile(file);
      await runGarmentDetection(prepared.dataUrl, prepared.mimeType);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '이미지 등록에 실패했습니다. 다시 시도해 주세요.'
      );
      setScanStage('error');
    }
  };

  const handleCameraCapture = async (rawDataUrl: string) => {
    setIsCameraOpen(false);
    try {
      const prepared = await compressDataUrl(rawDataUrl);
      await runGarmentDetection(prepared.dataUrl, prepared.mimeType);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '촬영한 이미지를 처리하지 못했습니다.'
      );
      setScanStage('error');
    }
  };

  const handleScanLookUrl = async (look: TrendLook) => {
    setActiveTab('lens');
    setErrorMessage(null);
    setScanStage('detecting');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const prepared = await loadImageUrlAsDataUrl(look.imageUrl);
      await runGarmentDetection(prepared.dataUrl, prepared.mimeType);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '선택한 착장 이미지를 불러오지 못했습니다.'
      );
      setScanStage('error');
    }
  };

  const executeAnalysis = useCallback(
    async (forceSimilarMode = false) => {
      if (!sourceImageUrl) return;
      if (forceSimilarMode) {
        setIsRetryingSimilar(true);
      } else {
        setScanStage('analyzing');
      }
      setErrorMessage(null);

      try {
        const cropped = await cropImageByBox2D(sourceImageUrl, selectedBox);
        setCroppedPreviewUrl(cropped);

        const activeItem = detectedItems.find((item) => item.id === selectedItemId);

        const res = await fetch('/api/vision/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            croppedImageBase64: cropped,
            fullImageBase64: sourceImageUrl,
            mimeType: sourceMimeType,
            selectedCategory: activeItem?.category || '',
            selectedLabel: activeItem?.label || '',
            persona: preferences.persona,
            forceSimilarMode,
          }),
        });

        const rawData = (await res.json()) as { error?: string };

        if (!res.ok) {
          throw new Error(rawData?.error || 'AI 상품 분석 중 오류가 발생했습니다.');
        }

        const data = validateAnalysisResponse(rawData, 'client:vision/analyze');

        const fullResult: FashionAnalysisResult = {
          id: `scan-${Date.now()}`,
          createdAt: new Date().toISOString(),
          fullImageUrl: sourceImageUrl,
          croppedImageUrl: cropped,
          selectedBox,
          matchStatus: data.matchStatus,
          matchSummary: data.matchSummary,
          dataLimitations: data.dataLimitations,
          product: data.product,
          offers: data.offers,
          similarStyles: data.similarStyles,
          groundingSources: data.groundingSources,
          searchMode: data.searchMode,
          elapsedMs: data.elapsedMs,
        };

        setAnalysisResult(fullResult);
        addHistoryRecord(fullResult);
        setScanStage('result');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : '상품 정보를 분석하지 못했습니다. 영역을 조정하거나 다시 시도해 주세요.'
        );
        setScanStage('error');
      } finally {
        setIsRetryingSimilar(false);
      }
    },
    [
      sourceImageUrl,
      selectedBox,
      detectedItems,
      selectedItemId,
      sourceMimeType,
      preferences.persona,
      addHistoryRecord,
    ]
  );

  const handleOpenSavedOrHistoryResult = useCallback((snapshot: FashionAnalysisResult) => {
    setSourceImageUrl(snapshot.fullImageUrl);
    setCroppedPreviewUrl(snapshot.croppedImageUrl);
    setSelectedBox(snapshot.selectedBox);
    setAnalysisResult(snapshot);
    setScanStage('result');
    setActiveTab('lens');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const heroLook = CURATED_TREND_LOOKS[0];
  const sampleLooks = CURATED_TREND_LOOKS.slice(1, 5);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111113] pb-16 md:pb-0">
      {/* Hidden Global Image File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onQuickScan={triggerFilePicker}
        wardrobeCount={savedItems.length}
      />

      <main className="flex-1">
        {activeTab === 'lens' && (
          <>
            {/* STAGE 1: HOME & AI LENS ENTRY */}
            {scanStage === 'idle' && (
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-16 space-y-20">
                {/* Split Editorial Hero (Dominant Single Visual Anchor) */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                  <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
                    <div className="space-y-5">
                      <p className="text-xs sm:text-sm font-medium text-zinc-500">
                        AI 비전 의류 인식 · 온라인 가격 비교 · 인근 오프라인 매장 안내
                      </p>

                      <h1 className="font-display text-[clamp(2.25rem,4.2vw,3.5rem)] font-extrabold tracking-tight leading-[1.12] text-[#111113] text-balance">
                        사진 한 장으로 찾는 정확한 브랜드와 최저가
                      </h1>

                      <p className="text-base text-zinc-600 leading-relaxed max-w-xl">
                        거리에서 본 착장이나 SNS 캡처 이미지를 올리면 AI가 의류 영역을 자동 분리해 브랜드·품번, 판매처별 할인·배송비, 가성비 대안과 지금 바로 입어볼 수 있는 주변 오프라인 매장까지 연결합니다.
                      </p>
                    </div>

                    {/* Interactive Upload & Camera Dropzone */}
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDropFile}
                      className={`p-6 sm:p-8 rounded-2xl bg-white border transition-colors ${
                        isDragging
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.03]'
                          : 'border-zinc-200 hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        <div className="space-y-1.5">
                          <h2 className="font-display text-lg font-bold text-[#111113]">
                            의류 사진 업로드 또는 촬영
                          </h2>
                          <p className="text-xs sm:text-sm text-zinc-500">
                            SNS 캡처, 데일리룩, 매장 촬영 사진 지원 · JPG, PNG, WebP (최대 12MB)
                          </p>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={triggerFilePicker}
                            className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] bg-[#111113] hover:bg-zinc-800 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                          >
                            <Upload className="w-4 h-4" />
                            <span>이미지 업로드</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsCameraOpen(true)}
                            className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] bg-white hover:bg-zinc-50 text-[#111113] border border-zinc-300 hover:border-[#111113] text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Camera className="w-4 h-4" />
                            <span>카메라 촬영</span>
                          </button>
                        </div>
                      </div>

                      {/* Inline Persona Mode Selector (Workspace Control below CTA, not in header) */}
                      <div className="mt-6 pt-5 border-t border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <span className="text-xs font-medium text-zinc-500">
                          탐색 우선순위 모드
                        </span>
                        <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg self-start sm:self-auto">
                          <button
                            type="button"
                            onClick={() =>
                              updatePreferences((prev) => ({ ...prev, persona: 'sns_style' }))
                            }
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              preferences.persona === 'sns_style'
                                ? 'bg-white text-[#111113] shadow-xs'
                                : 'text-zinc-600 hover:text-[#111113]'
                            }`}
                          >
                            SNS 스타일 탐색형
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updatePreferences((prev) => ({ ...prev, persona: 'smart_value' }))
                            }
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              preferences.persona === 'smart_value'
                                ? 'bg-white text-[#111113] shadow-xs'
                                : 'text-zinc-600 hover:text-[#111113]'
                            }`}
                          >
                            스마트 가성비 탐색형
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Editorial Lookbook Live Scan Showcase */}
                  <div className="lg:col-span-5">
                    <button
                      type="button"
                      onClick={() => handleScanLookUrl(heroLook)}
                      className="group relative w-full h-full min-h-[420px] lg:min-h-[500px] rounded-2xl overflow-hidden bg-zinc-200 border border-zinc-200 text-left block cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                    >
                      {heroImgFailed ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-zinc-500">
                          <ScanLine className="w-10 h-10 mb-3 text-zinc-400" />
                          <p className="text-sm font-semibold text-zinc-700">{heroLook.title}</p>
                        </div>
                      ) : (
                        <img
                          src={heroLook.imageUrl}
                          alt={heroLook.title}
                          referrerPolicy="no-referrer"
                          onError={() => setHeroImgFailed(true)}
                          className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      )}

                      {/* Subtle Architectural Viewfinder Box Hint on Coat */}
                      <div className="pointer-events-none absolute top-[35%] left-[32%] w-[36%] h-[34%] border border-white/85 rounded-xs transition-transform duration-200 group-hover:scale-[1.02]">
                        <span className="absolute -top-1 -left-1 w-2.5 h-2.5 border-t-2 border-l-2 border-white" />
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 border-t-2 border-r-2 border-white" />
                        <span className="absolute -bottom-1 -left-1 w-2.5 h-2.5 border-b-2 border-l-2 border-white" />
                        <span className="absolute -bottom-1 -right-1 w-2.5 h-2.5 border-b-2 border-r-2 border-white" />
                      </div>

                      {/* Measured Scrim Overlay */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-6 pt-16 text-white">
                        <p className="text-xs text-zinc-300">
                          {heroLook.district} · {heroLook.styleCategory}
                        </p>
                        <div className="mt-1.5 flex items-end justify-between gap-4">
                          <p className="font-display text-lg font-bold leading-snug">
                            {heroLook.title}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-white whitespace-nowrap shrink-0 underline underline-offset-4">
                            <span>즉시 스캔</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>
                </section>

                {/* Section 2: Quick-Test Sample Editorial Looks */}
                <section className="pt-12 border-t border-zinc-200">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-zinc-500">
                        사진이 준비되지 않았다면 클릭 한 번으로 전체 스캔 과정을 체험하세요
                      </p>
                      <h2 className="font-display text-2xl font-bold tracking-tight text-[#111113] mt-1">
                        인기 서울 착장 바로 스캔하기
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('trends')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-[#111113] whitespace-nowrap cursor-pointer self-start sm:self-auto"
                    >
                      <span>트렌드 렌즈 전체 보기</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6">
                    {sampleLooks.map((look) => (
                      <button
                        key={look.id}
                        type="button"
                        onClick={() => handleScanLookUrl(look)}
                        className="group text-left bg-white border border-zinc-200 rounded-xl overflow-hidden hover:border-zinc-400 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col"
                      >
                        <div className="aspect-[3/4] w-full bg-zinc-100 overflow-hidden">
                          <img
                            src={look.imageUrl}
                            alt={look.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                        <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <p className="text-[11px] text-zinc-500">
                              {look.district} · {look.styleCategory}
                            </p>
                            <h3 className="text-sm font-bold text-[#111113] mt-1 leading-snug line-clamp-2">
                              {look.title}
                            </h3>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] pt-1">
                            <ScanLine className="w-3.5 h-3.5" />
                            <span>AI 영역 스캔</span>
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Section 3: 4-Step Editorial O2O Flow */}
                <section className="pt-12 border-t border-zinc-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                    {[
                      {
                        step: '01. 이미지 등록',
                        desc: '카메라 촬영 또는 갤러리·SNS 캡처 이미지를 업로드하면 즉시 해상도와 의류 포함 여부를 검증합니다.',
                      },
                      {
                        step: '02. 의류 영역 선택',
                        desc: 'AI가 아우터·상의·하의·가방을 자동 분리하며, 드래그로 원하는 영역만 정밀하게 수정할 수 있습니다.',
                      },
                      {
                        step: '03. 가격·대안 비교',
                        desc: '브랜드·품번 정보와 온라인 판매처별 할인가·배송비·재고를 비교하고 가성비 유사 스타일을 추천합니다.',
                      },
                      {
                        step: '04. 오프라인 시착',
                        desc: '현재 위치 또는 주요 상권 기준으로 해당 브랜드를 직접 입어볼 수 있는 인근 매장과 길찾기를 안내합니다.',
                      },
                    ].map((item) => (
                      <div key={item.step} className="space-y-2">
                        <h3 className="font-display text-sm font-bold text-[#111113]">
                          {item.step}
                        </h3>
                        <p className="text-xs text-zinc-600 leading-relaxed">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* STAGE: ERROR / RE-UPLOAD BRANCH (PRD §4.2) */}
            {scanStage === 'error' && (
              <section className="max-w-[720px] mx-auto px-4 sm:px-6 py-16">
                <div className="bg-white border border-zinc-200 rounded-2xl p-8 text-center space-y-5">
                  <AlertCircle className="w-10 h-10 text-rose-600 mx-auto" />
                  <div className="space-y-2">
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113]">
                      이미지 등록 또는 분석을 완료하지 못했습니다
                    </h1>
                    <p className="text-sm text-zinc-600 leading-relaxed">
                      {errorMessage || '의류가 선명하게 보이는 다른 이미지로 다시 시도해 주세요.'}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={triggerFilePicker}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#111113] text-white text-sm font-semibold rounded-xl hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>다른 이미지 재업로드</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCameraOpen(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-white text-[#111113] border border-zinc-300 hover:border-[#111113] text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>카메라로 다시 촬영</span>
                    </button>
                    <button
                      type="button"
                      onClick={resetToHomeScanner}
                      className="text-xs font-semibold text-zinc-500 hover:text-[#111113] px-3 py-2 cursor-pointer"
                    >
                      홈으로 돌아가기
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* STAGE: DETECTING GARMENTS */}
            {scanStage === 'detecting' && (
              <section className="max-w-[760px] mx-auto px-4 sm:px-6 py-16">
                <div className="bg-white border border-zinc-200 rounded-2xl p-8 flex flex-col items-center text-center space-y-6">
                  {sourceImageUrl && (
                    <div className="relative w-56 aspect-[3/4] rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200">
                      <img
                        src={sourceImageUrl}
                        alt="분석 중인 이미지"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                        <Loader2 className="w-8 h-8 text-white animate-spin" />
                      </div>
                    </div>
                  )}
                  <div className="space-y-2">
                    <h1 className="font-display text-xl font-bold text-[#111113]">
                      사진 속 의류 영역을 자동 인식하고 있습니다
                    </h1>
                    <p className="text-sm text-zinc-500">
                      아우터, 상의, 하의, 가방, 신발 영역을 분리하는 중입니다. 잠시만 기다려 주세요.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* STAGE 2: GARMENT REGION SELECTION & MANUAL CROP */}
            {scanStage === 'selecting' && sourceImageUrl && (
              <RegionSelector
                imageUrl={sourceImageUrl}
                detectedItems={detectedItems}
                overallStyle={overallStyle}
                selectedBox={selectedBox}
                selectedItemId={selectedItemId}
                onSelectDetectedItem={(item) => {
                  setSelectedItemId(item.id);
                  setSelectedBox(item.box2d);
                }}
                onCustomBoxChange={(box) => {
                  setSelectedItemId(null);
                  setSelectedBox(box);
                }}
                onConfirmAnalyze={() => executeAnalysis(false)}
                onChangeImage={resetToHomeScanner}
                isAnalyzing={false}
              />
            )}

            {/* STAGE 3: ANALYZING PRODUCT + PRICES + SIMILAR STYLES */}
            {scanStage === 'analyzing' && (
              <section className="max-w-[760px] mx-auto px-4 sm:px-6 py-16">
                <div className="bg-white border border-zinc-200 rounded-2xl p-8 flex flex-col items-center text-center space-y-6">
                  <div className="relative w-52 aspect-[3/4] rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200">
                    <img
                      src={croppedPreviewUrl || sourceImageUrl}
                      alt="선택된 의류 영역"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-zinc-100"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <Loader2 className="w-8 h-8 text-white animate-spin" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <h1 className="font-display text-xl font-bold text-[#111113]">
                      브랜드·품번·온라인 최저가와 유사 스타일을 검색 중입니다
                    </h1>
                    <p className="text-sm text-zinc-500">
                      선택한 영역의 소재·실루엣 특징을 바탕으로 국내 주요 판매처 정보를 조회하고 있습니다.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* STAGE 4: FULL EXPLORATION RESULT (REQ-02, REQ-03, REQ-04) */}
            {scanStage === 'result' && analysisResult && (
              <AnalysisResultView
                result={analysisResult}
                persona={preferences.persona}
                defaultDistrictId={preferences.defaultDistrictId}
                folders={folders}
                savedItems={savedItems}
                onSaveItem={saveToWardrobe}
                onRemoveItem={removeFromWardrobe}
                onCreateFolder={createFolder}
                onEditRegion={() => {
                  setScanStage('selecting');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onNewImage={resetToHomeScanner}
                onRetrySimilarMode={() => executeAnalysis(true)}
                isRetrying={isRetryingSimilar}
              />
            )}
          </>
        )}

        {activeTab === 'trends' && (
          <TrendLensView
            defaultDistrictId={preferences.defaultDistrictId}
            onScanTrendLook={handleScanLookUrl}
          />
        )}

        {activeTab === 'wardrobe' && (
          <WardrobeView
            folders={folders}
            savedItems={savedItems}
            onCreateFolder={createFolder}
            onDeleteFolder={deleteFolder}
            onRemoveItem={removeFromWardrobe}
            onMoveItem={moveItemToFolder}
            onOpenAnalysis={handleOpenSavedOrHistoryResult}
            onGoToScanner={resetToHomeScanner}
          />
        )}

        {activeTab === 'mypage' && (
          <MyPageView
            preferences={preferences}
            scanHistory={scanHistory}
            savedCount={savedItems.length}
            onUpdatePreferences={updatePreferences}
            onOpenHistoryItem={handleOpenSavedOrHistoryResult}
            onRemoveHistoryItem={removeHistoryRecord}
            onClearHistory={clearHistory}
            onGoToScanner={resetToHomeScanner}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="mt-16 border-t border-zinc-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="space-y-1">
            <p className="font-display font-semibold text-[#111113]">Fashion Scanner</p>
            <p>AI 비전 의류 인식 · 온라인 가격 비교 · 인근 오프라인 매장 O2O 탐색 플랫폼</p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setActiveTab('lens')}
              className="hover:text-[#111113] cursor-pointer"
            >
              AI 렌즈
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trends')}
              className="hover:text-[#111113] cursor-pointer"
            >
              트렌드 렌즈
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('wardrobe')}
              className="hover:text-[#111113] cursor-pointer"
            >
              마이 옷장
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('mypage')}
              className="hover:text-[#111113] cursor-pointer"
            >
              마이페이지
            </button>
          </div>
        </div>
      </footer>

      {/* Live WebRTC Camera Capture Modal */}
      <CameraModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
        onFallbackUpload={triggerFilePicker}
      />
    </div>
  );
}
