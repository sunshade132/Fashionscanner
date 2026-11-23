import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, Crop, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import type { Box2D, DetectedGarment } from '../types/fashion';

interface RegionSelectorProps {
  imageUrl: string;
  detectedItems: DetectedGarment[];
  overallStyle: string;
  selectedBox: Box2D;
  selectedItemId: string | null;
  onSelectDetectedItem: (item: DetectedGarment) => void;
  onCustomBoxChange: (box: Box2D) => void;
  onConfirmAnalyze: () => void;
  onChangeImage: () => void;
  isAnalyzing: boolean;
}

export function RegionSelector({
  imageUrl,
  detectedItems,
  overallStyle,
  selectedBox,
  selectedItemId,
  onSelectDetectedItem,
  onCustomBoxChange,
  onConfirmAnalyze,
  onChangeImage,
  isAnalyzing,
}: RegionSelectorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isManualDrawMode, setIsManualDrawMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);

  const getNormalizedCoords = (e: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    return { x, y };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isManualDrawMode) return;
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(coords);
    onCustomBoxChange([coords.y, coords.x, Math.min(1000, coords.y + 40), Math.min(1000, coords.x + 40)]);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isManualDrawMode || !dragStart) return;
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    const ymin = Math.min(dragStart.y, coords.y);
    const xmin = Math.min(dragStart.x, coords.x);
    const ymax = Math.max(dragStart.y, coords.y);
    const xmax = Math.max(dragStart.x, coords.x);
    if (ymax - ymin >= 30 && xmax - xmin >= 30) {
      onCustomBoxChange([ymin, xmin, ymax, xmax]);
    }
  };

  const handlePointerUp = () => {
    if (!isManualDrawMode) return;
    setDragStart(null);
  };

  const [ymin, xmin, ymax, xmax] = selectedBox;
  const activeItem = detectedItems.find((item) => item.id === selectedItemId);

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-zinc-200">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            1단계 이미지 등록 완료 · 2단계 의류 영역 확인 및 수정
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111113] mt-1">
            검색할 의류 영역을 선택하세요
          </h1>
        </div>
        <button
          type="button"
          onClick={onChangeImage}
          disabled={isAnalyzing}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>다른 사진 선택</span>
        </button>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Interactive Image Canvas with Bounding Boxes */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-zinc-500">
              {isManualDrawMode
                ? '이미지 위를 드래그해 원하는 의류 영역을 직접 지정하세요'
                : 'AI가 자동 인식한 박스 중 원하는 아이템을 클릭하세요'}
            </span>
            <button
              type="button"
              onClick={() => setIsManualDrawMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isManualDrawMode
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
              }`}
            >
              <Crop className="w-3.5 h-3.5" />
              <span>{isManualDrawMode ? '직접 지정 중' : '영역 직접 수정'}</span>
            </button>
          </div>

          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`relative w-full overflow-hidden rounded-xl bg-zinc-100 border border-zinc-200 select-none ${
              isManualDrawMode ? 'cursor-crosshair touch-none' : ''
            }`}
          >
            <img
              src={imageUrl}
              alt="스캔 대상 의류 이미지"
              referrerPolicy="no-referrer"
              className="w-full h-auto max-h-[640px] object-contain block mx-auto"
              draggable={false}
            />

            {/* Subtle dark scrim outside active box */}
            <div className="pointer-events-none absolute inset-0 bg-black/25" />

            {/* Unselected detected boxes (clickable when not in manual draw mode) */}
            {!isManualDrawMode &&
              detectedItems.map((item) => {
                const isSelected = item.id === selectedItemId;
                if (isSelected) return null;
                const [iy1, ix1, iy2, ix2] = item.box2d;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectDetectedItem(item)}
                    aria-label={`${item.label} 선택`}
                    style={{
                      top: `${iy1 / 10}%`,
                      left: `${ix1 / 10}%`,
                      height: `${(iy2 - iy1) / 10}%`,
                      width: `${(ix2 - ix1) / 10}%`,
                    }}
                    className="absolute border border-white/75 hover:border-white bg-white/10 hover:bg-white/20 transition-colors cursor-pointer group"
                  >
                    <span className="absolute -top-6 left-0 px-2 py-0.5 bg-[#111113]/85 text-white text-[11px] font-medium whitespace-nowrap rounded">
                      {item.category}
                    </span>
                  </button>
                );
              })}

            {/* Active Selected Region */}
            <div
              style={{
                top: `${ymin / 10}%`,
                left: `${xmin / 10}%`,
                height: `${(ymax - ymin) / 10}%`,
                width: `${(xmax - xmin) / 10}%`,
              }}
              className="pointer-events-none absolute border-2 border-[#2563EB] bg-transparent shadow-[0_0_0_9999px_rgba(17,17,19,0.32)] transition-[top,left,width,height] duration-150"
            >
              {/* Crisp corner handles */}
              <span className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-[#2563EB] rounded-xs" />
              <span className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-[#2563EB] rounded-xs" />
              <span className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-[#2563EB] rounded-xs" />
              <span className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-[#2563EB] rounded-xs" />
              <span className="absolute -top-7 left-0 px-2.5 py-1 bg-[#1D4ED8] text-white text-[11px] font-semibold whitespace-nowrap rounded">
                {activeItem ? `${activeItem.category} · ${activeItem.label}` : '직접 지정 영역'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Detected Items List & Manual Fine-Tune Controls */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
              <h2 className="font-display text-base font-semibold text-[#111113]">
                AI 자동 인식 아이템 ({detectedItems.length})
              </h2>
              <span className="text-xs text-zinc-500">{overallStyle}</span>
            </div>

            {detectedItems.length > 0 ? (
              <div className="mt-3 divide-y divide-zinc-200 border-b border-zinc-200">
                {detectedItems.map((item) => {
                  const isSelected = item.id === selectedItemId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIsManualDrawMode(false);
                        onSelectDetectedItem(item);
                      }}
                      className={`w-full text-left py-3.5 px-3 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#1D4ED8]/6' : 'hover:bg-zinc-100/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <span className={isSelected ? 'text-[#1D4ED8] font-semibold' : ''}>
                            {item.category}
                          </span>
                          {item.color && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.color}</span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-[#111113] truncate mt-0.5">
                          {item.label}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                          isSelected ? 'text-[#1D4ED8]' : 'text-zinc-400'
                        }`}
                      >
                        {isSelected ? '선택됨' : '선택'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-4 text-sm text-zinc-600 leading-relaxed">
                자동으로 분리된 개별 아이템이 없습니다. 이미지 위에서 영역 직접 수정 버튼을 눌러 검색할 의류를 지정하거나 전체 영역으로 검색하세요.
              </p>
            )}
          </div>

          {/* Manual Padding / Full-Frame Reset Controls */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                영역 빠른 조정
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsManualDrawMode(false);
                  if (detectedItems[0]) {
                    onSelectDetectedItem(detectedItems[0]);
                  } else {
                    onCustomBoxChange([100, 100, 900, 900]);
                  }
                }}
                className="inline-flex items-center gap-1 text-zinc-500 hover:text-[#111113] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>초기화</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsManualDrawMode(false);
                  onCustomBoxChange([80, 120, 920, 880]);
                }}
                className="px-3 py-2 min-h-[40px] text-xs font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors cursor-pointer"
              >
                전체 착장 영역
              </button>
              <button
                type="button"
                onClick={() => setIsManualDrawMode((prev) => !prev)}
                className="px-3 py-2 min-h-[40px] text-xs font-medium text-zinc-700 bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg transition-colors cursor-pointer"
              >
                {isManualDrawMode ? '자동 선택 모드로' : '마우스·터치로 직접 그리기'}
              </button>
            </div>
          </div>

          {/* Primary Confirm CTA */}
          <div className="pt-4">
            <button
              type="button"
              onClick={onConfirmAnalyze}
              disabled={isAnalyzing}
              className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[52px] bg-[#111113] hover:bg-zinc-800 disabled:bg-zinc-400 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
            >
              <Search className="w-4 h-4" />
              <span>{isAnalyzing ? '브랜드·가격·판매처 분석 중...' : '이 영역으로 AI 상품·가격 검색'}</span>
            </button>
            <p className="text-xs text-zinc-500 mt-2.5 leading-relaxed">
              선택한 의류 영역을 기반으로 브랜드·품번 식별, 국내 주요 온라인몰 가격 비교, 유사 스타일 및 인근 오프라인 취급 매장을 분석합니다.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
