"use client";

import { IntentLink as Link } from "@/components/intent-link";
import { useRouter } from "@void/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { useAsyncOptions } from "@ui-sdk/react/async-options";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandStatus,
} from "@ui-sdk/react/command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogShortcut,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { fetchSuggestions, searchPageHref, SUGGEST_DEBOUNCE_MS } from "@/components/search/suggest";
import {
  isSuggestLeague,
  MAX_SUGGEST_QUERY,
  MIN_SUGGEST_QUERY,
  type SuggestLeague,
} from "@/lib/football/search";
import { SuggestionRow, suggestionValue } from "@/components/search/suggestion-row";
import { activeLeague } from "@/components/layout/nav-config";

const SCOPES: { value: SuggestLeague; label: string }[] = [
  { value: "all", label: "All" },
  { value: "nfl", label: "NFL" },
  { value: "college", label: "College" },
];
const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * The header's search: ⌘K, Ctrl+K or "/" opens a palette scoped to the league
 * in view. Suggestions open directly; Enter with nothing highlighted runs the
 * league's full player search.
 */
function leagueInView(): SuggestLeague {
  return activeLeague(window.location.pathname)?.id ?? "all";
}

// iOS Safari draws its toolbars opaque while the page can't scroll, so a
// scroll lock flashes them on every open and close. Touch screens leave the
// page scrollable and the backdrop and panel refuse to pan it (globals.css).
const TOUCH_ONLY = "(hover: none) and (pointer: coarse)";
function subscribeTouchOnly(onChange: () => void) {
  const query = window.matchMedia?.(TOUCH_ONLY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}
const touchOnly = () => window.matchMedia?.(TOUCH_ONLY).matches ?? false;

export function SearchPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Closing to open a result leaves focus to the next page. Handing it back
  // to the trigger after typing makes WebKit draw the trigger's focus ring on
  // the page the reader lands on.
  const [leaving, setLeaving] = useState(false);
  const [scope, setScope] = useState<SuggestLeague>("all");
  const [query, setQuery] = useState("");
  const lockFree = useSyncExternalStore(subscribeTouchOnly, touchOnly, () => false);
  const highlighted = useRef<string | null>(null);
  const scopeRef = useRef(scope);
  useEffect(() => {
    scopeRef.current = scope;
  }, [scope]);
  const results = useAsyncOptions(
    (text, { signal }) => fetchSuggestions(text, scopeRef.current, { signal }),
    { debounce: SUGGEST_DEBOUNCE_MS },
  );
  const { setQuery: search } = results;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (editable(event.target)) return;
      event.preventDefault();
      setScope(leagueInView());
      setLeaving(false);
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (query.trim().length >= MIN_SUGGEST_QUERY) search(query);
    // A new scope reruns the current text.
  }, [scope, query, search]);

  function close() {
    setLeaving(true);
    setOpen(false);
  }
  function runSearch() {
    if (query.trim().length < MIN_SUGGEST_QUERY) return;
    close();
    void router.visit(searchPageHref(query, scope));
  }

  return (
    <Dialog
      open={open}
      modal={lockFree ? "trap-focus" : true}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setLeaving(false);
          setScope(leagueInView());
        }
      }}
    >
      <DialogTrigger
        shortcut="mod+k"
        className="search-trigger"
        aria-label="Search players and teams"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="search-trigger-label">Search players and teams</span>
        <DialogShortcut className="search-trigger-kbd" />
      </DialogTrigger>
      <DialogBackdrop className="palette-backdrop" />
      <DialogContent
        className="palette surface-glass"
        initialFocus="[data-slot=command-input]"
        finalFocus={leaving ? "none" : "trigger"}
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command
          filter={false}
          status={results.status}
          query={query}
          onQueryChange={(next) => setQuery(next)}
          onValueChange={(value) => {
            highlighted.current = value;
          }}
          onAction={close}
          className="flex min-h-0 flex-col"
        >
          <div className="flex items-center gap-2 border-b dotted-edge px-3">
            <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <CommandInput
              aria-label="Search players and teams"
              placeholder="Search players and teams…"
              maxLength={MAX_SUGGEST_QUERY}
              spellCheck={false}
              enterKeyHint="search"
              className="palette-input"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !highlighted.current) {
                  event.preventDefault();
                  runSearch();
                }
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-3 px-3 py-2">
            <SegmentedControl
              aria-label="Search in"
              value={scope}
              onValueChange={(value) => isSuggestLeague(value) && setScope(value)}
              className="segmented"
            >
              <SegmentedControlIndicator className="segmented-indicator" />
              {SCOPES.map((item) => (
                <SegmentedControlItem
                  key={item.value}
                  value={item.value}
                  className="segmented-item"
                >
                  {item.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <CommandStatus className="text-xs text-muted-foreground">
              {(state) =>
                query.trim().length < MIN_SUGGEST_QUERY
                  ? ""
                  : state.loading
                    ? "Searching…"
                    : `${state.count} ${state.count === 1 ? "match" : "matches"}`
              }
            </CommandStatus>
          </div>
          <CommandEmpty className="px-4 pt-2 pb-5 text-sm text-muted-foreground">
            {(state) =>
              query.trim().length < MIN_SUGGEST_QUERY
                ? "Type at least two letters of a player or team."
                : state.loading || results.items.length > 0
                  ? null
                  : "No suggestions. Press Enter to search all players."
            }
          </CommandEmpty>
          <CommandList className="palette-list">
            {query.trim().length >= MIN_SUGGEST_QUERY &&
              results.items.map((suggestion) => (
                <CommandItem
                  key={suggestionValue(suggestion)}
                  value={suggestionValue(suggestion)}
                  label={suggestion.name}
                  render={<Link href={suggestion.href} />}
                  className="search-option"
                >
                  <SuggestionRow suggestion={suggestion} showLeague={scope === "all"} />
                  <CornerDownLeft aria-hidden="true" className="search-option-enter size-3.5" />
                </CommandItem>
              ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
