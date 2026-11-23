import { Bookmark, Camera, Compass, ScanLine, User } from 'lucide-react';
import type { NavTab } from '../types/fashion';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickScan: () => void;
  wardrobeCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'lens', label: 'AI 렌즈' },
  { id: 'trends', label: '트렌드 렌즈' },
  { id: 'wardrobe', label: '마이 옷장' },
  { id: 'mypage', label: '마이페이지' },
];

export function TopNav({ activeTab, onSelectTab, onQuickScan, wardrobeCount }: TopNavProps) {
  return (
    <>
      {/* Desktop & Mobile Top Navigation — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('lens')}
            className="font-display text-lg font-bold tracking-tight text-[#111113] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D4ED8]"
          >
            Fashion Scanner
          </button>

          {/* Zone 2: 4 Clean Single-Line Text Nav Links */}
          <nav
            aria-label="주요 메뉴"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D4ED8] ${
                    isActive
                      ? 'text-[#111113] font-semibold'
                      : 'text-zinc-500 hover:text-[#111113]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'wardrobe' && wardrobeCount > 0 && (
                    <span className="ml-1 text-xs font-mono-num text-zinc-400">
                      {wardrobeCount}
                    </span>
                  )}
                  <span
                    className={`absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-[#111113] transition-opacity duration-150 ${
                      isActive ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onQuickScan}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-[#111113] hover:bg-zinc-800 active:scale-[0.98] rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
            >
              <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>사진 스캔</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Navigation (< 15% sticky height cap) */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-zinc-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          {[
            { id: 'lens' as NavTab, label: 'AI 렌즈', Icon: ScanLine },
            { id: 'trends' as NavTab, label: '트렌드', Icon: Compass },
            { id: 'wardrobe' as NavTab, label: '옷장', Icon: Bookmark },
            { id: 'mypage' as NavTab, label: '마이', Icon: User },
          ].map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors cursor-pointer ${
                  isActive ? 'text-[#1D4ED8]' : 'text-zinc-500 hover:text-[#111113]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.75} aria-hidden="true" />
                <span className="text-[11px] font-medium whitespace-nowrap">
                  {label}
                  {id === 'wardrobe' && wardrobeCount > 0 ? ` (${wardrobeCount})` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
