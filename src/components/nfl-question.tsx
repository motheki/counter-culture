"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { ArrowUp, ChevronDown, Search } from "lucide-react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import { formatStat, statKind } from "@/lib/format";
import { QUESTION_METRICS, QUESTION_EXAMPLES } from "@/lib/nfl-question-catalog";
import { isNflQuestionResult, type PublicQuestionResult } from "@/lib/nfl-question-types";
import { isRecord } from "@/lib/nflread";
import { playerHref } from "@/components/nfl-ui";
import { InfoTip } from "@/components/layout/info-tip";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";

const GROUPS: { id: string; label: string }[] = [
  { id: "passing", label: "Passing" },
  { id: "rushing", label: "Rushing" },
  { id: "receiving", label: "Receiving" },
  { id: "defensive", label: "Defense" },
  { id: "kicking", label: "Kicking" },
  { id: "punting", label: "Punting" },
  { id: "returns", label: "Returns" },
  { id: "snaps", label: "Snaps" },
];
const metricGroups = GROUPS.map((group) => ({
  ...group,
  metrics: QUESTION_METRICS.filter(
    (metric) => metric.category.replace(/^(?:ngs|pfr)_/, "") === group.id,
  ),
})).filter((group) => group.metrics.length > 0);

function StatisticPicker({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (label: string) => void;
}) {
  return (
    <Combobox<string>
      disabled={disabled}
      autoHighlight
      onValueChange={(value) => {
        const metric = QUESTION_METRICS.find((item) => item.key === value);
        if (metric) onPick(metric.label);
      }}
    >
      <ComboboxLabel className="sr-only">Explore a statistic</ComboboxLabel>
      <div
        data-stat-picker
        className="flex h-11 w-full items-center rounded-lg border border-dotted border-input bg-card pl-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 sm:w-56"
      >
        <ComboboxInput
          placeholder={`Any of ${QUESTION_METRICS.length} statistics`}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <ComboboxTrigger
          aria-label="Show statistics"
          className="flex size-10 shrink-0 items-center justify-center text-muted-foreground"
        >
          <ChevronDown aria-hidden="true" className="size-4" />
        </ComboboxTrigger>
      </div>
      <ComboboxContent
        anchor="[data-stat-picker]"
        sideOffset={6}
        align="start"
        className="filter-select-content z-50 min-w-64"
      >
        <ComboboxEmpty className="px-3 py-2 text-sm text-muted-foreground">
          No matching statistic
        </ComboboxEmpty>
        <ComboboxList>
          {metricGroups.map((group) => (
            <ComboboxGroup key={group.id}>
              <ComboboxGroupLabel className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {group.label}
              </ComboboxGroupLabel>
              {group.metrics.map((metric) => (
                <ComboboxItem
                  key={metric.key}
                  value={metric.key}
                  label={metric.label}
                  className="filter-select-item min-h-9 py-1.5"
                >
                  {metric.label}
                </ComboboxItem>
              ))}
            </ComboboxGroup>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function NflQuestion({ season }: { season?: number }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<PublicQuestionResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function ask(text: string) {
    if (!text.trim()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setQuestion(text);
    setPending(true);
    setError(null);
    setInvalid(false);
    setResult(null);
    const params = new URLSearchParams({ question: text.trim() });
    if (season !== undefined) params.set("season", String(season));
    try {
      const response = await fetch(`/api/nfl/ask?${params}`, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
        headers: { Accept: "application/json" },
      });
      const data: unknown = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 400) {
          setInvalid(true);
          setError(
            isRecord(data) && typeof data.message === "string"
              ? data.message
              : "Try a player name, a leaderboard, or two players and one statistic.",
          );
          return;
        }
        throw new Error("Question unavailable");
      }
      if (!isNflQuestionResult(data)) throw new Error("Invalid answer");
      setResult(data);
    } catch {
      if (!controller.signal.aborted) setError("Statistics are temporarily unavailable.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <section
      aria-label="Ask a football question"
      data-slot="card"
      className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-3 dotted-card sm:p-4"
    >
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Field data-invalid={invalid || undefined} className="min-w-0 flex-1 gap-0">
          <FieldLabel htmlFor="football-question" className="sr-only">
            Your football question
          </FieldLabel>
          <InputGroup className="bg-card">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              ref={input}
              id="football-question"
              value={question}
              onValueChange={(value) => {
                setQuestion(value);
                setInvalid(false);
              }}
              placeholder="Ask about a player or statistic"
              maxLength={200}
              required
              autoComplete="off"
              enterKeyHint="search"
              aria-invalid={invalid || undefined}
              aria-describedby="question-help"
              aria-controls="football-answer"
              className="min-w-0 text-ellipsis"
            />
            {/* The addon's own inset assumes a button as tall as the field and
                pulls it 0.3rem outward, which pushed this smaller one onto the
                border. No pull, and the same 5px the button has above and below. */}
            <InputGroupAddon align="inline-end" className="pr-1.25 has-[>button]:mr-0">
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-xs"
                aria-label="Ask"
                className="size-8 rounded-md"
                disabled={pending || !question.trim()}
              >
                <ArrowUp aria-hidden="true" className="size-4" />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <FieldDescription id="question-help" className="sr-only">
            Regular season{season ? `, ${season} unless you name a year` : ""}
          </FieldDescription>
        </Field>
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <StatisticPicker
              disabled={pending}
              onPick={(label) => void ask(`${label} leaders${season ? ` in ${season}` : ""}`)}
            />
          </div>
          <InfoTip label="Question syntax">
            Regular season, {season ? `${season} unless you name a year` : "latest season"}. Ask for
            a player (“Find A.J. Brown”), a leaderboard (“Top 10 sacks in 2024”), two players and
            one statistic, or a career total.
          </InfoTip>
        </div>
      </form>
      <ul
        aria-label="Example questions"
        className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 sm:flex-wrap"
      >
        {QUESTION_EXAMPLES.map((example) => (
          <li key={example} className="shrink-0">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setQuestion(example);
                setInvalid(false);
                input.current?.focus();
              }}
              className="inline-flex h-8 items-center rounded-full border dotted-edge px-3 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
      <div id="football-answer" aria-busy={pending} className="flex flex-col gap-3 empty:hidden">
        {pending && (
          <>
            <p role="status" className="sr-only">
              Looking up statistics…
            </p>
            <Skeleton className="h-40 w-full" />
          </>
        )}
        {error && (
          <p role="alert" className="rounded-lg border dotted-edge px-3 py-2 text-sm">
            <span className="font-medium">
              {invalid ? "Try a more specific question" : "Answer unavailable"}
            </span>{" "}
            <span className="text-muted-foreground">{error}</span>
          </p>
        )}
        {result && <QuestionAnswer result={result} />}
      </div>
    </section>
  );
}

export function QuestionAnswer({ result }: { result: PublicQuestionResult }) {
  const kind = statKind(result.metric.key, result.metric.label);
  const max = Math.max(0, ...result.rows.map((row) => Math.abs(row.value)));
  const seasons = new Set(result.rows.map((row) => row.season ?? result.season));
  return (
    <section
      aria-label="Question result"
      className="flex flex-col gap-2 border-t border-border pt-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold" aria-live="polite">
          {result.title}
        </h3>
        <Badge variant="secondary">{result.scope ?? `${result.season} · REG`}</Badge>
        {result.explanation && <InfoTip label="About this answer">{result.explanation}</InfoTip>}
      </div>
      {result.kind === "players" ? (
        result.matches.length ? (
          <ul className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.matches.map((player) => (
              <li key={`${player.playerId}-${player.season}`} className="border-b dotted-edge">
                <Link
                  href={playerHref(player.playerId, player.season)}
                  className="flex min-h-11 items-center justify-between gap-3 text-sm hover:underline"
                >
                  <span className="font-medium">{player.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {player.position} · {player.team ?? "No team"} · {player.season}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">No matching players</p>
        )
      ) : result.rows.length ? (
        <Table aria-label={`${result.metric.label}, ${result.scope ?? result.season}`}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead numeric className="w-8">
                #
              </TableHead>
              <TableHead>Player</TableHead>
              <TableHead>Team</TableHead>
              <TableHead>
                <abbr title="Position" className="no-underline">
                  Pos
                </abbr>
              </TableHead>
              {seasons.size > 1 && <TableHead numeric>Season</TableHead>}
              <TableHead numeric className="w-full">
                {result.metric.label}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.map((row) => (
              <TableRow key={`${row.playerId}-${row.season ?? result.season}`}>
                <TableCell numeric className="text-muted-foreground">
                  {row.rank}
                </TableCell>
                <TableCell>
                  <Link
                    className="inline-flex min-h-9 items-center font-medium hover:underline"
                    href={playerHref(row.playerId, row.season ?? result.season)}
                  >
                    {row.name}
                  </Link>
                </TableCell>
                <TableCell>{row.team ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{row.position || "—"}</TableCell>
                {seasons.size > 1 && <TableCell numeric>{row.season ?? result.season}</TableCell>}
                <TableCell numeric>
                  <span className="flex items-center justify-end gap-3">
                    <span aria-hidden="true" className="hidden h-1.5 w-full max-w-64 sm:flex">
                      <span
                        className="ml-auto h-full rounded-full bg-(--chart-1)"
                        style={{
                          width: `${max ? (Math.abs(row.value) / max) * 100 : 0}%`,
                        }}
                      />
                    </span>
                    <span className="min-w-14 font-semibold">{formatStat(row.value, kind)}</span>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="py-4 text-sm text-muted-foreground">
          No matching statistics. Try another year or a full name.
        </p>
      )}
    </section>
  );
}
