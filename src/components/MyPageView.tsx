import { Bell, Clock, MapPin, ScanLine, Trash2, UserCheck } from 'lucide-react';
import { FASHION_DISTRICTS } from '../data/catalog';
import type { FashionAnalysisResult, UserPersona, UserPreferences } from '../types/fashion';
import { formatKrw } from '../utils/imageUtils';

interface MyPageViewProps {
  preferences: UserPreferences;
  scanHistory: FashionAnalysisResult[];
  savedCount: number;
  onUpdatePreferences: (updater: (prev: UserPreferences) => UserPreferences) => void;
  onOpenHistoryItem: (result: FashionAnalysisResult) => void;
  onRemoveHistoryItem: (id: string) => void;
  onClearHistory: () => void;
  onGoToScanner: () => void;
}

const PERSONA_OPTIONS: Array<{
  id: UserPersona;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'sns_style',
    title: 'SNS 스타일 탐색형',
    subtitle: '정확한 브랜드·모델명·품번 식별과 주요 공식 판매처 탐색을 우선합니다.',
  },
  {
    id: 'smart_value',
    title: '스마트 가성비 탐색형',
    subtitle: '판매처별 할인·배송비 비교와 합리적인 가격대의 유사 스타일 대안을 우선 강조합니다.',
  },
];

export function MyPageView({
  preferences,
  scanHistory,
  savedCount,
  onUpdatePreferences,
  onOpenHistoryItem,
  onRemoveHistoryItem,
  onClearHistory,
  onGoToScanner,
}: MyPageViewProps) {
  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14 space-y-12">
      <div className="pb-8 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            마이페이지 · 탐색 스타일 설정 · 알림 · 최근 스캔 기록
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111113] mt-2">
            계정 및 탐색 설정
          </h1>
        </div>
        <div className="flex items-center gap-4 text-xs text-zinc-500 font-mono-num">
          <span>스캔 기록 {scanHistory.length}건</span>
          <span aria-hidden="true">·</span>
          <span>마이 옷장 {savedCount}건</span>
        </div>
      </div>

      {/* Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Persona & District Preferences */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-zinc-500" />
              <h2 className="font-display text-lg font-bold text-[#111113]">탐색 유형 선택</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {PERSONA_OPTIONS.map((option) => {
                const isSelected = preferences.persona === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences((prev) => ({ ...prev, persona: option.id }))
                    }
                    className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1D4ED8]/6 border-[#1D4ED8] text-[#111113]'
                        : 'bg-white border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#111113]">{option.title}</span>
                      <span
                        className={`text-xs font-semibold ${
                          isSelected ? 'text-[#1D4ED8]' : 'text-zinc-400'
                        }`}
                      >
                        {isSelected ? '적용 중' : '선택'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 mt-2 leading-relaxed">{option.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 pt-6 border-t border-zinc-200">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-zinc-500" />
              <h2 className="font-display text-lg font-bold text-[#111113]">
                기본 오프라인 상권 및 사이즈
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="default-district"
                  className="block text-xs font-medium text-zinc-600 mb-1.5"
                >
                  기본 오프라인 매장 기준 상권
                </label>
                <select
                  id="default-district"
                  value={preferences.defaultDistrictId}
                  onChange={(e) =>
                    onUpdatePreferences((prev) => ({
                      ...prev,
                      defaultDistrictId: e.target.value,
                    }))
                  }
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                >
                  {FASHION_DISTRICTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="preferred-size"
                  className="block text-xs font-medium text-zinc-600 mb-1.5"
                >
                  선호 사이즈 메모
                </label>
                <input
                  id="preferred-size"
                  type="text"
                  value={preferences.preferredSize}
                  onChange={(e) =>
                    onUpdatePreferences((prev) => ({
                      ...prev,
                      preferredSize: e.target.value,
                    }))
                  }
                  placeholder="예: L / 270"
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Notification Settings */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-zinc-500" />
              <h2 className="font-display text-lg font-bold text-[#111113]">알림 설정</h2>
            </div>

            <div className="divide-y divide-zinc-200">
              {[
                {
                  key: 'priceDrop' as const,
                  title: '저장 상품 가격 하락 알림',
                  desc: '마이 옷장에 저장한 상품의 온라인 최저가가 변동될 때 알림을 받습니다.',
                },
                {
                  key: 'restock' as const,
                  title: '품절 상품 재입고 알림',
                  desc: '품절 상태였던 스캔 상품이 주요 판매처에 재입고되면 안내합니다.',
                },
                {
                  key: 'nearbyPopup' as const,
                  title: '주변 브랜드 팝업·매장 소식',
                  desc: '설정한 기본 상권 인근 브랜드 플래그십 및 팝업 오픈 정보를 받아봅니다.',
                },
              ].map((item) => {
                const enabled = preferences.notifications[item.key];
                return (
                  <div key={item.key} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#111113]">{item.title}</p>
                      <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={item.title}
                      onClick={() =>
                        onUpdatePreferences((prev) => ({
                          ...prev,
                          notifications: {
                            ...prev.notifications,
                            [item.key]: !prev.notifications[item.key],
                          },
                        }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        enabled ? 'bg-[#1D4ED8]' : 'bg-zinc-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Scan History Section */}
      <div className="pt-10 border-t border-zinc-200 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-zinc-500" />
            <h2 className="font-display text-xl font-bold text-[#111113]">최근 탐색 기록</h2>
          </div>
          {scanHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs font-medium text-zinc-500 hover:text-rose-600 transition-colors cursor-pointer"
            >
              전체 기록 삭제
            </button>
          )}
        </div>

        {scanHistory.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-zinc-700">최근 스캔한 의류 탐색 기록이 없습니다.</p>
            <button
              type="button"
              onClick={onGoToScanner}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] bg-[#111113] text-white text-xs font-semibold rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <ScanLine className="w-4 h-4" />
              <span>첫 의류 스캔 시작하기</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {scanHistory.map((item) => {
              const bestPrice =
                item.offers.length > 0
                  ? Math.min(...item.offers.map((o) => o.salePrice).filter((p) => p > 0))
                  : item.product.estimatedRetailPrice;

              return (
                <div
                  key={item.id}
                  className="bg-white border border-zinc-200 rounded-xl p-4 flex gap-4 items-center hover:border-zinc-400 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenHistoryItem(item)}
                    className="w-20 h-24 rounded-lg overflow-hidden bg-zinc-100 border border-zinc-200 shrink-0 cursor-pointer"
                  >
                    <img
                      src={item.croppedImageUrl}
                      alt={item.product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span className="font-semibold text-[#1D4ED8] truncate">
                        {item.product.brand}
                      </span>
                      <span className="font-mono-num shrink-0">
                        {new Date(item.createdAt).toLocaleDateString('ko-KR')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenHistoryItem(item)}
                      className="block text-left text-sm font-bold text-[#111113] hover:text-[#1D4ED8] truncate w-full cursor-pointer"
                    >
                      {item.product.name}
                    </button>
                    <p className="text-xs font-mono-num font-semibold text-zinc-700">
                      {formatKrw(Number.isFinite(bestPrice) ? bestPrice : 0)}
                    </p>
                    <div className="pt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => onOpenHistoryItem(item)}
                        className="text-xs font-semibold text-zinc-700 hover:text-[#111113] underline underline-offset-4 cursor-pointer"
                      >
                        결과 다시 보기
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveHistoryItem(item.id)}
                        aria-label="기록 삭제"
                        className="p-1 text-zinc-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
