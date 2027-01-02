"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { listPlaces, searchPlaces } from "@/lib/geocode/places";
import type { StationClassification, StationWithMeta } from "@/lib/types/station";

export interface SearchFilters {
  q: string;
  city: string;
  state: string;
  classification: StationClassification | "";
  /** Only stations listing this octane or higher; 0 for any. */
  minOctane: number;
}

export interface GeocodeSuggestion {
  id: string;
  label: string;
  lat: number;
  lng: number;
  city?: string;
  state?: string;
  zip?: string;
}

interface SearchBarProps {
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
  onSearch: () => void;
  onUseLocation: () => void;
  onSelectLocation: (suggestion: GeocodeSuggestion) => void;
  /** Stations matching the current text; 0 makes Search look up a place. */
  matchCount: number;
  /** Used to look up cities when the search service cannot be reached. */
  stations: StationWithMeta[];
  loading?: boolean;
  classificationChips?: React.ReactNode;
  routeSearch?: React.ReactNode;
}

/** US ZIP (optionally +4) or Canadian postal code. */
const POSTAL_CODE = /^(\d{5}(-\d{4})?|[a-z]\d[a-z]\s?\d[a-z]\d)$/i;

export function SearchBar({
  filters,
  onChange,
  onSearch,
  onUseLocation,
  onSelectLocation,
  matchCount,
  stations,
  loading,
  classificationChips,
  routeSearch,
}: SearchBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = "geocode-suggestions-list";
  const [activeIndex, setActiveIndex] = useState(-1);
  const [notice, setNotice] = useState<string | null>(null);
  // Text already resolved by a pick or a submit; don't suggest for it again.
  const settledQueryRef = useRef<string | null>(null);
  const requestRef = useRef(0);
  const currentQueryRef = useRef(filters.q);
  const stationsRef = useRef(stations);

  useEffect(() => {
    currentQueryRef.current = filters.q;
    stationsRef.current = stations;
  }, [filters.q, stations]);

  const fetchSuggestions = useCallback(async (query: string) => {
    const request = ++requestRef.current;
    setGeocoding(true);
    try {
      const response = await fetch(
        `/api/geocode?q=${encodeURIComponent(query.trim())}`
      );
      if (!response.ok) throw new Error("Place search failed");
      const data = await response.json();
      const results: GeocodeSuggestion[] = data.suggestions ?? [];
      // A slower, older request must not replace newer suggestions.
      if (request === requestRef.current) setSuggestions(results);
      return results;
    } catch {
      // Offline, cities can still be found in the saved station list.
      const results = searchPlaces(listPlaces(stationsRef.current), query);
      if (request === requestRef.current) setSuggestions(results);
      return results;
    } finally {
      if (request === requestRef.current) setGeocoding(false);
    }
  }, []);

  useEffect(() => {
    const query = filters.q;
    const timer = window.setTimeout(async () => {
      if (settledQueryRef.current === query) return;
      if (query.trim().length < 2) {
        setSuggestions([]);
        setSuggestionsOpen(false);
        return;
      }
      const results = await fetchSuggestions(query);
      if (settledQueryRef.current !== query) {
        setActiveIndex(-1);
        setSuggestionsOpen(results.length > 0);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [filters.q, fetchSuggestions]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setSuggestionsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function selectSuggestion(suggestion: GeocodeSuggestion) {
    settledQueryRef.current = suggestion.label;
    setSuggestionsOpen(false);
    setActiveIndex(-1);
    onSelectLocation(suggestion);
  }

  /** Enter or Search: a place when the text names one, else a text filter. */
  async function submit() {
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      selectSuggestion(suggestions[activeIndex]);
      return;
    }
    const query = filters.q.trim();
    setSuggestionsOpen(false);
    // Listings carry no ZIP codes, so a ZIP has to be looked up as a place.
    const needsLookup =
      query.length >= 2 &&
      settledQueryRef.current !== filters.q &&
      (matchCount === 0 || POSTAL_CODE.test(query));
    if (!needsLookup) {
      onSearch();
      return;
    }
    settledQueryRef.current = filters.q;
    const [first] = await fetchSuggestions(query);
    // The search moved on while this lookup was running.
    if (currentQueryRef.current !== filters.q) return;
    if (first) selectSuggestion(first);
    else {
      setSuggestionsOpen(false);
      setNotice(
        navigator.onLine
          ? `No place found for “${query}”.`
          : `No place found for “${query}”. Offline, search by city; ZIP codes and addresses need a connection.`
      );
    }
  }

  return (
    <div
      ref={containerRef}
      className="absolute inset-x-0 top-0 z-20 mx-auto max-w-lg px-3 pt-3"
    >
      <div className="rounded-2xl border border-zinc-200 bg-white/95 p-3 shadow-lg shadow-zinc-900/5 backdrop-blur-sm">
        <div className="relative flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              type="search"
              value={filters.q}
              onChange={(e) => {
                settledQueryRef.current = null;
                setNotice(null);
                onChange({ ...filters, q: e.target.value });
              }}
              aria-label="Search city, ZIP, or address"
              onFocus={() =>
                suggestions.length > 0 && setSuggestionsOpen(true)
              }
              placeholder="Search city, ZIP, or address"
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void submit();
                }
                if (e.key === "Escape") {
                  setSuggestionsOpen(false);
                  setActiveIndex(-1);
                }
                if (e.key === "ArrowDown" && suggestions.length > 0) {
                  e.preventDefault();
                  setSuggestionsOpen(true);
                  setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
                }
                if (e.key === "ArrowUp" && suggestions.length > 0) {
                  e.preventDefault();
                  setSuggestionsOpen(true);
                  setActiveIndex((i) => Math.max(i - 1, 0));
                }
              }}
              role="combobox"
              aria-expanded={suggestionsOpen}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
              }
            />
            {suggestionsOpen && suggestions.length > 0 && (
              <ul
                id={listboxId}
                className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-zinc-200 bg-white py-1 shadow-lg"
                role="listbox"
              >
                {suggestions.map((suggestion, index) => (
                  <li
                    key={suggestion.id}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                  >
                    <button
                      type="button"
                      onClick={() => selectSuggestion(suggestion)}
                      className={`w-full px-3 py-2 text-left text-sm hover:bg-zinc-50 ${
                        index === activeIndex
                          ? "bg-sky-50 text-sky-900"
                          : "text-zinc-800"
                      }`}
                    >
                      {suggestion.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={loading}
            className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {loading ? "..." : "Search"}
          </button>
        </div>

        {geocoding && filters.q.length >= 2 && (
          <p className="mt-1 text-xs text-zinc-500">Finding locations…</p>
        )}

        {notice && (
          <p className="mt-1 text-xs text-amber-800" role="status">
            {notice}
          </p>
        )}

        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onUseLocation}
            className="rounded-full border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Use my location
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-full border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            {expanded ? "Hide filters" : "More filters"}
          </button>
        </div>

        {classificationChips && (
          <div className="mt-2">{classificationChips}</div>
        )}

        {routeSearch}

        {expanded && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={filters.city}
              onChange={(e) => onChange({ ...filters, city: e.target.value })}
              placeholder="City"
              aria-label="City"
              className="rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            />
            <input
              type="text"
              value={filters.state}
              onChange={(e) => onChange({ ...filters, state: e.target.value })}
              placeholder="State (e.g. MD)"
              aria-label="State or province"
              className="rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            />
            <select
              aria-label="Station type"
              value={filters.classification}
              onChange={(e) =>
                onChange({
                  ...filters,
                  classification: e.target.value as SearchFilters["classification"],
                })
              }
              className="rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            >
              <option value="">All types</option>
              <option value="car">Car stations</option>
              <option value="boat">Boat docks</option>
              <option value="dual">Car & boat</option>
            </select>
            <select
              aria-label="Octane"
              value={filters.minOctane}
              onChange={(e) =>
                onChange({ ...filters, minOctane: Number(e.target.value) })
              }
              className="rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2"
            >
              <option value={0}>Any octane</option>
              <option value={89}>89 or higher</option>
              <option value={91}>91 or higher</option>
              <option value={93}>93 or higher</option>
              <option value={100}>100 or higher (race)</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
}
