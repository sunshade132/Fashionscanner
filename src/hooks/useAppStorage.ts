import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_WARDROBE_FOLDERS } from '../data/catalog';
import type {
  FashionAnalysisResult,
  SavedWardrobeItem,
  UserPreferences,
  WardrobeFolder,
} from '../types/fashion';

const STORAGE_KEYS = {
  folders: 'fashion_scanner_folders_v1',
  saved: 'fashion_scanner_saved_v1',
  history: 'fashion_scanner_history_v1',
  prefs: 'fashion_scanner_prefs_v1',
};

const DEFAULT_PREFS: UserPreferences = {
  persona: 'sns_style',
  defaultDistrictId: 'seongsu',
  preferredSize: 'M / 265',
  notifications: {
    priceDrop: true,
    restock: true,
    nearbyPopup: false,
  },
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota overflow silently; keep latest state in memory
  }
}

export function useAppStorage() {
  const [folders, setFolders] = useState<WardrobeFolder[]>(() =>
    safeRead<WardrobeFolder[]>(STORAGE_KEYS.folders, DEFAULT_WARDROBE_FOLDERS)
  );
  const [savedItems, setSavedItems] = useState<SavedWardrobeItem[]>(() =>
    safeRead<SavedWardrobeItem[]>(STORAGE_KEYS.saved, [])
  );
  const [scanHistory, setScanHistory] = useState<FashionAnalysisResult[]>(() =>
    safeRead<FashionAnalysisResult[]>(STORAGE_KEYS.history, [])
  );
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    safeRead<UserPreferences>(STORAGE_KEYS.prefs, DEFAULT_PREFS)
  );

  useEffect(() => {
    safeWrite(STORAGE_KEYS.folders, folders);
  }, [folders]);

  useEffect(() => {
    safeWrite(STORAGE_KEYS.saved, savedItems);
  }, [savedItems]);

  useEffect(() => {
    // Keep at most 12 recent history items to protect localStorage quota
    safeWrite(STORAGE_KEYS.history, scanHistory.slice(0, 12));
  }, [scanHistory]);

  useEffect(() => {
    safeWrite(STORAGE_KEYS.prefs, preferences);
  }, [preferences]);

  const addHistoryRecord = useCallback((result: FashionAnalysisResult) => {
    setScanHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== result.id);
      return [result, ...filtered].slice(0, 12);
    });
  }, []);

  const removeHistoryRecord = useCallback((id: string) => {
    setScanHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearHistory = useCallback(() => {
    setScanHistory([]);
  }, []);

  const saveToWardrobe = useCallback((item: SavedWardrobeItem) => {
    setSavedItems((prev) => {
      const existingIdx = prev.findIndex((x) => x.id === item.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = item;
        return next;
      }
      return [item, ...prev];
    });
  }, []);

  const removeFromWardrobe = useCallback((id: string) => {
    setSavedItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const moveItemToFolder = useCallback((itemId: string, folderId: string) => {
    setSavedItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, folderId } : item))
    );
  }, []);

  const createFolder = useCallback((name: string): WardrobeFolder | null => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const folder: WardrobeFolder = {
      id: `folder-${Date.now()}`,
      name: trimmed,
    };
    setFolders((prev) => [...prev, folder]);
    return folder;
  }, []);

  const deleteFolder = useCallback((folderId: string) => {
    if (folderId === 'wishlist') return;
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
    setSavedItems((prev) =>
      prev.map((item) => (item.folderId === folderId ? { ...item, folderId: 'wishlist' } : item))
    );
  }, []);

  const updatePreferences = useCallback((updater: (prev: UserPreferences) => UserPreferences) => {
    setPreferences(updater);
  }, []);

  return {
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
  };
}
