import { useMemo, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { CURATED_TREND_LOOKS, TREND_KEYWORDS } from '../data/catalog';
import type { TrendLook } from '../types/fashion';

interface TrendLensViewProps {
  onScanTrendLook: (look: TrendLook) => void;
}

export function TrendLensView({ onScanTrendLook }: TrendLensViewProps) {
  const [selectedKeyword, setSelectedKeyword] = useState<string>('전체');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredLooks = useMemo(() => {
    if (selectedKeyword === '전체') return CURATED_TREND_LOOKS;
    return CURATED_TREND_LOOKS.filter((look) => look.keywords.includes(selectedKeyword));
  }, [selectedKeyword]);

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-zinc-500">
          트렌드 렌즈 · 서울 주요 상권 인기 검색어 및 착장 큐레이션
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111113] mt-2 text-balance">
          지금 가장 많이 스캔되는 인기 착장
        </h1>
        <p className="mt-3 text-sm sm:text-base text-zinc-600 leading-relaxed">
          마음에 드는 착장을 선택하면 즉시 AI 렌즈로 연결되어 개별 아우터·상의·하의·가방의 브랜드와 최저가, 주변 매장을 확인할 수 있습니다.
        </p>
      </div>

      {/* Popular Trend Keywords (Interactive Filter Controls) */}
      <div className="mt-8 flex items-center gap-2 overflow-x-auto pb-2">
        {TREND_KEYWORDS.map((keyword) => {
          const isActive = selectedKeyword === keyword;
          return (
            <button
              key={keyword}
              type="button"
              onClick={() => setSelectedKeyword(keyword)}
              className={`px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#111113] text-white border-[#111113]'
                  : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 hover:text-[#111113]'
              }`}
            >
              {keyword}
            </button>
          );
        })}
      </div>

      {/* Editorial 3-Column Lookbook Grid */}
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
        {filteredLooks.map((look) => {
          const hasImgError = failedImages[look.id];
          return (
            <article
              key={look.id}
              className="group bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 hover:border-zinc-400"
            >
              <div>
                <div className="relative aspect-[3/4] bg-zinc-100 overflow-hidden">
                  {hasImgError ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-100 text-zinc-500">
                      <ScanLine className="w-8 h-8 mb-2 text-zinc-400" />
                      <p className="text-sm font-semibold text-zinc-700">{look.title}</p>
                    </div>
                  ) : (
                    <img
                      src={look.imageUrl}
                      alt={look.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [look.id]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <span>{look.district}</span>
                    <span aria-hidden="true">·</span>
                    <span>{look.styleCategory}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{look.scanCountText}</span>
                  </div>

                  <h2 className="font-display text-lg font-bold text-[#111113] leading-snug">
                    {look.title}
                  </h2>

                  <p className="text-xs text-zinc-500 leading-relaxed">
                    인식 가능 아이템: {look.featuredItems.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2">
                <button
                  type="button"
                  onClick={() => onScanTrendLook(look)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#111113] hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  <ScanLine className="w-4 h-4" />
                  <span>이 착장 AI 렌즈로 스캔</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
