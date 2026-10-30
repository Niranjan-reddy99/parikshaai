import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { API_BASE, apiFetch } from '../lib/api';
import { runWithAbort } from '../lib/requestAbort';
import { type CatalogCommissionDetail, type CatalogSummary, type CommissionMap, type FeedSummary } from '../types/index';

// ── Cache helpers (shared with consumers) ────────────────────────────────────

export const CATALOG_CACHE_KEY = "catalog_summary_v19_institutional";
export const FEED_CACHE_KEY = "feed_summary_v17_institutional";
const COMMISSION_CATALOG_CACHE_PREFIX = "catalog_commission_v2:";
const META_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const META_FOREGROUND_TIMEOUT_MS = 12000;
const META_BACKGROUND_TIMEOUT_MS = 6000;

const SHELL_CATALOG_SUMMARY: CatalogSummary = {
  total_questions: 11810,
  stale: true,
  commissions: [
    { commission: "UPSC", full_name: "Civil Services", questions: 835, years: 3, papers: 6, logo: "/assets/commission-emblems/upsc.png" },
    { commission: "APPSC", full_name: "Andhra Pradesh", questions: 3494, years: 5, papers: 22, logo: "/assets/commission-emblems/appsc.png" },
    { commission: "TSPSC", full_name: "Telangana", questions: 3443, years: 4, papers: 21, logo: "/assets/commission-emblems/tspsc.jpg" },
    { commission: "TSLPRB", full_name: "TS Police", questions: 2600, years: 4, papers: 6, logo: "/assets/commission-emblems/tslprb.png" },
    { commission: "APSLPRB", full_name: "AP Police", questions: 200, years: 1, papers: 1, logo: "/assets/commission-emblems/apslprb.png" },
    { commission: "AP", full_name: "AP Govt", questions: 1037, years: 1, papers: 13, logo: null },
  ],
};

export function readFreshMetaCache<T>(key: string): T | null {
  try {
    const cached = localStorage.getItem(key);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (!parsed?.ts || Date.now() - Number(parsed.ts) > META_CACHE_MAX_AGE_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed.data as T;
  } catch {
    return null;
  }
}

function hasUsableCatalogSummary(data: CatalogSummary | null | undefined): data is CatalogSummary {
  const commissions = Array.isArray(data?.commissions) ? data.commissions : [];
  return (
    Number(data?.total_questions || 0) > 0 ||
    commissions.some((item) => Number(item?.questions || 0) > 0 || Number(item?.papers || 0) > 0)
  );
}

// ── Context types ─────────────────────────────────────────────────────────────

interface CatalogContextValue {
  catalogSummary: CatalogSummary | null;
  commissionCatalogs: CommissionMap;
  loadingCommissions: Record<string, boolean>;
  feedSummary: FeedSummary | null;
  dataLoading: boolean;
  globalError: string | null;
  feedLoading: boolean;
  setGlobalError: (error: string | null | ((prev: string | null) => string | null)) => void;
  fetchData: (options?: { background?: boolean }) => Promise<void>;
  fetchFeedData: (options?: { background?: boolean }) => Promise<boolean>;
  loadCommissionCatalog: (commission: string) => Promise<Record<string, any> | null>;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

type MetaFetchResult = { ok: true; kind?: undefined } | { ok: false; kind: 'http' | 'network' };

// ── Provider ──────────────────────────────────────────────────────────────────

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const catalogRequestRef = useRef<Promise<MetaFetchResult> | null>(null);
  // in-flight guard: maps commission key → the running promise so concurrent callers share it.
  // Value type explicitly includes | undefined — a plain index signature claims every key maps
  // to a defined Promise, which isn't true for a key that was never set (or was deleted after
  // the request settled); the presence check below relies on that actually being undefined.
  const commissionRequestsRef = useRef<Record<string, Promise<Record<string, any> | null> | undefined>>({});

  const [catalogSummary, setCatalogSummary] = useState<CatalogSummary | null>(() => {
    const cached = readFreshMetaCache<CatalogSummary>(CATALOG_CACHE_KEY);
    if (hasUsableCatalogSummary(cached)) return cached;
    try {
      localStorage.removeItem(CATALOG_CACHE_KEY);
    } catch { }
    return SHELL_CATALOG_SUMMARY;
  });
  const [commissionCatalogs, setCommissionCatalogs] = useState<CommissionMap>(() => {
    const cached = readFreshMetaCache<CatalogSummary>(CATALOG_CACHE_KEY);
    const legacyMap = hasUsableCatalogSummary(cached) ? cached.commission_map : undefined;
    return legacyMap || {};
  });
  const [loadingCommissions, setLoadingCommissions] = useState<Record<string, boolean>>({});
  const [feedSummary, setFeedSummary] = useState<FeedSummary | null>(() =>
    readFreshMetaCache<FeedSummary>(FEED_CACHE_KEY)
  );
  const [dataLoading, setDataLoading] = useState(false);
  const [feedLoading, setFeedLoading] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [catalogRetryCount, setCatalogRetryCount] = useState(0);

  const fetchJsonWithTimeout = useCallback(async <T,>(
    url: string,
    ms = META_FOREGROUND_TIMEOUT_MS,
    headers?: HeadersInit | (() => Promise<HeadersInit | undefined>),
    auth: 'session' | 'none' = 'session',
  ): Promise<{ ok: boolean; status: number; data: T | null }> => {
    const ac = new AbortController();
    const timer = window.setTimeout(() => ac.abort(), ms);
    try {
      const resolvedHeaders = typeof headers === 'function' ? await runWithAbort(headers, ac.signal) : headers;
      const response = await apiFetch(url, { signal: ac.signal, headers: resolvedHeaders }, { auth });
      const data = response.ok ? await runWithAbort<T>(() => response.json(), ac.signal) : null;
      return { ok: response.ok, status: response.status, data };
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  const fetchData = async (options?: { background?: boolean }) => {
    if (!user) return;
    const background = options?.background === true;
    if (!background) setCatalogRetryCount(0);
    const hasVisibleCatalog = hasUsableCatalogSummary(catalogSummary);

    const fetchCatalog = async (): Promise<MetaFetchResult> => {
      if (catalogRequestRef.current) return catalogRequestRef.current;

      const request = (async (): Promise<MetaFetchResult> => {
        try {
          const res = await fetchJsonWithTimeout<CatalogSummary>(
            `${API_BASE}/meta/catalog`,
            background ? META_BACKGROUND_TIMEOUT_MS : META_FOREGROUND_TIMEOUT_MS,
            // These endpoints are public. A stalled login refresh must not
            // prevent an exam catalogue request from reaching the backend.
            undefined, 'none',
          );
          if (!res.ok) return { ok: false as const, kind: "http" as const };
          const data = res.data;
          const staleResponse = data?.stale;
          if (!hasUsableCatalogSummary(data)) {
            try {
              localStorage.removeItem(CATALOG_CACHE_KEY);
            } catch { }
            return { ok: false as const, kind: staleResponse ? "http" as const : "network" as const };
          }
          setCatalogSummary(data);
          if (data?.commission_map) {
            setCommissionCatalogs(data.commission_map);
          }
          try {
            localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ data, ts: Date.now() }));
          } catch { }
          return { ok: true as const };
        } catch {
          return { ok: false as const, kind: "network" as const };
        } finally {
          catalogRequestRef.current = null;
        }
      })();

      const tracked = request.then(result => {
        setCatalogRetryCount(count => result.ok ? 0 : Math.min(count + 1, 3));
        return result;
      });
      catalogRequestRef.current = tracked;
      return tracked;
    };

    if (!background && !hasVisibleCatalog) setDataLoading(true);

    const catalogResult = await fetchCatalog();

    if (!background && !hasVisibleCatalog) setDataLoading(false);

    if (catalogResult.ok) {
      setGlobalError(null);
    }
    if (!catalogResult.ok) {
      if (hasVisibleCatalog && catalogRetryCount >= 2) {
        setGlobalError("Couldn't refresh the catalog. Saved exam information is still available; please retry.");
      } else if (!hasVisibleCatalog) {
        setGlobalError(
          catalogResult.kind === "network"
            ? "Couldn't connect — check your internet connection and try again."
            : "Something went wrong loading your data. Please try again."
        );
      }
    }
  };

  // Cold Render starts can outlast the first request. Retry public catalog reads
  // twice in the background, while keeping cached information visible.
  const fetchDataRef = useRef(fetchData);
  fetchDataRef.current = fetchData;
  useEffect(() => {
    setCatalogRetryCount(0);
    if (!user) return;
    const reconnect = () => {
      setCatalogRetryCount(0);
      void fetchDataRef.current({ background: true });
    };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [user?.uid]);
  useEffect(() => {
    if (!user || catalogRetryCount < 1 || catalogRetryCount > 2) return;
    const timer = window.setTimeout(() => {
      void fetchDataRef.current({ background: true });
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [user?.uid, catalogRetryCount]);

  const fetchFeedData = useCallback(async (options?: { background?: boolean }): Promise<boolean> => {
    if (!user) return false;
    const background = options?.background === true;
    const hasVisibleFeed = Boolean(feedSummary);
    if (!background && !hasVisibleFeed) setFeedLoading(true);
    try {
      const res = await fetchJsonWithTimeout<FeedSummary>(
        `${API_BASE}/meta/feed`,
        background ? META_BACKGROUND_TIMEOUT_MS : META_FOREGROUND_TIMEOUT_MS,
        async () => {
          const token = await user.getIdToken(false);
          return token ? { Authorization: `Bearer ${token}` } : undefined;
        },
      );
      if (!res.ok) {
        if (!background && !hasVisibleFeed && res.status === 403) {
          setGlobalError(
            "PYQ Feed is available for Premium users."
          );
        }
        return false;
      }
      const data = res.data;
      if (!data) return false;
      setFeedSummary(data);
      try {
        localStorage.setItem(FEED_CACHE_KEY, JSON.stringify({ data, ts: Date.now() }));
      } catch { }
      return true;
    } catch {
      return false;
    } finally {
      if (!background && !hasVisibleFeed) setFeedLoading(false);
    }
  }, [feedSummary, fetchJsonWithTimeout, user]);

  const loadCommissionCatalog = useCallback(async (commission: string): Promise<Record<string, any> | null> => {
    const key = (commission || '').trim().toUpperCase();
    if (!key) return null;

    // Guard 1: already loaded into state — return synchronously
    if (commissionCatalogs[key]) return commissionCatalogs[key];

    // Guard 2: already in-flight — return the same promise instead of starting a new fetch
    if (commissionRequestsRef.current[key]) return commissionRequestsRef.current[key];

    const cacheKey = `${COMMISSION_CATALOG_CACHE_PREFIX}${key}`;
    const cached = readFreshMetaCache<CatalogCommissionDetail>(cacheKey);
    if (cached?.exam_map) {
      setCommissionCatalogs((prev) => ({ ...prev, [cached.commission || key]: cached.exam_map }));
      return cached.exam_map;
    }

    setLoadingCommissions((prev) => ({ ...prev, [key]: true }));

    const request: Promise<Record<string, any> | null> = (async () => {
      try {
        const res = await fetchJsonWithTimeout<CatalogCommissionDetail>(
          `${API_BASE}/meta/catalog/commission/${encodeURIComponent(key)}`,
          META_FOREGROUND_TIMEOUT_MS,
          undefined, 'none',
        );
        if (!res.ok) return null;
        const data = res.data;
        if (!data?.exam_map) return null;
        setCommissionCatalogs((prev) => ({ ...prev, [data.commission || key]: data.exam_map }));
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ data, ts: Date.now() }));
        } catch { }
        return data.exam_map;
      } catch {
        return null;
      } finally {
        delete commissionRequestsRef.current[key];
        setLoadingCommissions((prev) => ({ ...prev, [key]: false }));
      }
    })();

    commissionRequestsRef.current[key] = request;
    return request;
  }, [commissionCatalogs, fetchJsonWithTimeout]);

  return (
    <CatalogContext.Provider value={{
      catalogSummary,
      commissionCatalogs,
      loadingCommissions,
      feedSummary,
      dataLoading,
      feedLoading,
      globalError,
      setGlobalError,
      fetchData,
      fetchFeedData,
      loadCommissionCatalog,
    }}>
      {children}
    </CatalogContext.Provider>
  );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used within CatalogProvider');
  return ctx;
}
