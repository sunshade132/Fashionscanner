import { useMemo, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  FolderPlus,
  ScanLine,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  FashionAnalysisResult,
  SavedWardrobeItem,
  WardrobeFolder,
} from '../types/fashion';
import { formatKrw } from '../utils/imageUtils';

interface WardrobeViewProps {
  folders: WardrobeFolder[];
  savedItems: SavedWardrobeItem[];
  onCreateFolder: (name: string) => WardrobeFolder | null;
  onDeleteFolder: (folderId: string) => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (itemId: string, folderId: string) => void;
  onOpenAnalysis: (snapshot: FashionAnalysisResult) => void;
  onGoToScanner: () => void;
}

export function WardrobeView({
  folders,
  savedItems,
  onCreateFolder,
  onDeleteFolder,
  onRemoveItem,
  onMoveItem,
  onOpenAnalysis,
  onGoToScanner,
}: WardrobeViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [newFolderName, setNewFolderName] = useState('');

  const filteredItems = useMemo(() => {
    if (selectedFolderId === 'all') return savedItems;
    return savedItems.filter((item) => item.folderId === selectedFolderId);
  }, [savedItems, selectedFolderId]);

  const handleAddFolder = () => {
    const created = onCreateFolder(newFolderName);
    if (created) {
      setNewFolderName('');
      setSelectedFolderId(created.id);
    }
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-zinc-200">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            마이 옷장 · 스크랩 폴더 관리 · 가격 재확인 및 구매처 이동
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111113] mt-2">
            저장한 의류 스크랩
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddFolder();
            }}
            placeholder="새 스크랩 폴더 추가"
            className="px-3.5 py-2 min-h-[40px] text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-[#1D4ED8] w-44 sm:w-52"
          />
          <button
            type="button"
            onClick={handleAddFolder}
            disabled={!newFolderName.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-[#111113] text-white disabled:opacity-40 text-xs font-semibold rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>폴더 생성</span>
          </button>
        </div>
      </div>

      {/* Folder Tabs */}
      <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setSelectedFolderId('all')}
          className={`px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedFolderId === 'all'
              ? 'bg-[#111113] text-white border-[#111113]'
              : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
          }`}
        >
          전체 ({savedItems.length})
        </button>
        {folders.map((folder) => {
          const count = savedItems.filter((item) => item.folderId === folder.id).length;
          const isActive = selectedFolderId === folder.id;
          return (
            <div key={folder.id} className="inline-flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setSelectedFolderId(folder.id)}
                className={`px-4 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#111113] text-white border-[#111113]'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                }`}
              >
                {folder.name} ({count})
              </button>
              {folder.id !== 'wishlist' && isActive && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteFolder(folder.id);
                    setSelectedFolderId('all');
                  }}
                  aria-label={`${folder.name} 폴더 삭제`}
                  className="ml-1 p-2 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Saved Items Grid or Empty State */}
      {filteredItems.length === 0 ? (
        <div className="mt-10 bg-white border border-zinc-200 rounded-2xl p-10 sm:p-16 text-center max-w-2xl mx-auto">
          <Bookmark className="w-8 h-8 text-zinc-400 mx-auto" />
          <h2 className="font-display text-lg font-bold text-[#111113] mt-4">
            아직 저장된 상품이 없습니다
          </h2>
          <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
            AI 렌즈로 의류를 스캔한 뒤 나중에 다시 확인하고 싶은 상품이나 가성비 대안을 폴더별로 정리해 보세요.
          </p>
          <button
            type="button"
            onClick={onGoToScanner}
            className="mt-6 inline-flex items-center gap-2 px-5 py-3 min-h-[44px] bg-[#111113] text-white text-sm font-semibold rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            <span>AI 렌즈로 의류 스캔하기</span>
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                {item.imageUrl ? (
                  <div className="aspect-[4/3] bg-zinc-100 border-b border-zinc-100 overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={`${item.brand} ${item.name}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-zinc-100"
                    />
                  </div>
                ) : (
                  <div className="h-24 bg-zinc-100 border-b border-zinc-100 flex items-center justify-between px-5">
                    <span className="text-xs font-medium text-zinc-500">
                      {item.type === 'similar' ? '유사 스타일 추천 저장' : '스캔 상품'}
                    </span>
                    <span className="text-xs font-semibold text-zinc-700">{item.category}</span>
                  </div>
                )}

                <div className="p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                    <span className="font-semibold text-[#1D4ED8] truncate">{item.brand}</span>
                    <span className="font-mono-num shrink-0">
                      {new Date(item.savedAt).toLocaleDateString('ko-KR')}
                    </span>
                  </div>
                  <h2 className="font-display text-base font-bold text-[#111113] leading-snug">
                    {item.name}
                  </h2>
                  {item.styleCode && (
                    <p className="text-xs font-mono-num text-zinc-500 truncate">
                      품번 {item.styleCode}
                    </p>
                  )}
                  <p className="font-mono-num text-lg font-bold text-[#111113] pt-1">
                    {formatKrw(item.lowestPrice)}
                    <span className="ml-1.5 text-xs font-normal text-zinc-500">
                      ({item.storeName})
                    </span>
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 space-y-3">
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-100">
                  <label className="text-xs text-zinc-500 shrink-0" htmlFor={`folder-${item.id}`}>
                    폴더
                  </label>
                  <select
                    id={`folder-${item.id}`}
                    value={item.folderId}
                    onChange={(e) => onMoveItem(item.id, e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-50 border border-zinc-200 rounded-lg text-zinc-800 focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {folders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label="저장 삭제"
                    className="p-2 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {item.analysisSnapshot && (
                    <button
                      type="button"
                      onClick={() => onOpenAnalysis(item.analysisSnapshot!)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-white border border-zinc-300 hover:border-[#111113] text-xs font-semibold text-[#111113] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>가격·매장 다시 보기</span>
                    </button>
                  )}
                  <a
                    href={item.purchaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-[#111113] hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>구매처 이동</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
