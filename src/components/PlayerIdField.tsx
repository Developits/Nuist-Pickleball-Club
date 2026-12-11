import { useEffect, useState } from "react";
import { searchPlayers, type SearchedPlayer } from "../api.ts";

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 px-3 text-base text-ink placeholder:text-slate-500 focus:border-court focus:outline-none";
const labelClass = "block text-sm font-medium text-slate-700";

export function PlayerIdField({
  id,
  label,
  value,
  onChange,
  recent = [],
  nextId,
  onSelectedName,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  recent?: SearchedPlayer[];
  nextId?: string;
  onSelectedName?: (name: string | null) => void;
}) {
  const [suggestions, setSuggestions] = useState<SearchedPlayer[]>([]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const query = value.trim();
    if (query.length < 2 || /^\d{12}$/.test(query)) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchPlayers(query)
        .then((players) => {
          if (!cancelled) {
            setSuggestions(players);
            setActiveIndex(players.length > 0 ? 0 : -1);
          }
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value]);

  const query = value.trim();
  const showSuggestions =
    focused &&
    suggestions.length > 0 &&
    query.length >= 2 &&
    !/^\d{12}$/.test(query);
  const showRecent =
    focused && !showSuggestions && query === "" && recent.length > 0;
  const items = showRecent ? recent : suggestions;

  function pick(player: SearchedPlayer) {
    setSelectedName(player.name);
    onSelectedName?.(player.name);
    setSuggestions([]);
    setActiveIndex(-1);
    onChange(player.student_id);
    if (nextId) {
      setTimeout(() => document.getElementById(nextId)?.focus(), 50);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        className={inputClass}
        autoComplete="off"
        placeholder="Type a name…"
        value={value}
        aria-expanded={showSuggestions || showRecent}
        aria-controls={`${id}-listbox`}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 120)}
        onChange={(e) => {
          setSelectedName(null);
          onSelectedName?.(null);
          setActiveIndex(-1);
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (!showSuggestions) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => (i + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
          } else if (e.key === "Enter" && activeIndex >= 0 && suggestions[activeIndex]) {
            e.preventDefault();
            pick(suggestions[activeIndex]);
          } else if (e.key === "Escape") {
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {selectedName ? (
        <p className="text-sm font-medium text-emerald-700">✓ {selectedName}</p>
      ) : null}
      {showSuggestions || showRecent ? (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={label}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
        >
          {showRecent ? (
            <li className="px-3 pt-2 text-xs font-bold tracking-widest text-slate-400 uppercase">
              Recent
            </li>
          ) : null}
          {items.map((player, index) => (
            <li key={player.id} role="option" aria-selected={index === activeIndex}>
              <button
                type="button"
                className={`min-h-11 w-full px-3 py-2 text-left text-base text-ink hover:bg-paper ${
                  !showRecent && index === activeIndex ? "bg-paper font-semibold" : ""
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(player)}
              >
                {player.name}{" "}
                <span className="text-slate-500">({player.student_id})</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
