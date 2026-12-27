"use client";

import { Button, CopyButton, InlineAlert, Tabs } from "@agent-tools/design-kit";
import type { FileDiffMetadata, SelectedLineRange } from "@pierre/diffs";
import {
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { DraftAnnotation, SavedAnnotation } from "./annotations";
import {
  column,
  copiedFeedback,
  type FeedbackDraft,
  type FeedbackTarget,
  fileDiff,
  firstChange,
  inPatch,
  type Lines,
  lineLabel,
  selectedRange,
} from "./feedback";
import styles from "./line-viewer.module.css";
import { ProposalControls, useProtectDrafts } from "./proposal-controls";

/** Keep the server's comparison readable even when the optional renderer
 * fails during mounting, highlighting or a layout switch. */
class LineFallback extends Component<{
  children: ReactNode;
  fallback: ReactNode;
}> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type Loaded = {
  Renderer: typeof import("@pierre/diffs/react").FileDiff;
  file: FileDiffMetadata;
};
type Draft = FeedbackDraft & { id: number };
const rangeOf = (lines: Lines): SelectedLineRange => ({
  side: column(lines),
  start: lines.start,
  end: lines.end,
});
const at = (lines: Lines) =>
  ({ side: column(lines), lineNumber: lines.end }) as const;

export function LineViewer({
  before,
  after,
  target,
  source,
  rendered,
  children,
}: {
  before: string;
  after: string;
  target: FeedbackTarget;
  source?: ReactNode;
  rendered: ReactNode;
  children: ReactNode;
}) {
  const [loaded, setLoaded] = useState<Loaded>();
  const [layout, setLayout] = useState("split");
  const [view, setView] = useState("diff");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [editing, setEditing] = useState<Draft>();
  useProtectDrafts(Boolean(editing) || drafts.length > 0);
  const [selection, setSelection] = useState<SelectedLineRange | null>(null);
  // Avoid rerendering the whole file on each keystroke. Keep the unsaved text
  // available if its inline editor unmounts while reading Rendered.
  const pending = useRef("");
  const [warning, setWarning] = useState("");
  useEffect(() => {
    if (!before && !after) return;
    let current = true;
    const phone = matchMedia("(width <= 768px)");
    const resize = () => setLayout(phone.matches ? "unified" : "split");
    resize();
    phone.addEventListener("change", resize);
    async function load() {
      const [file, { FileDiff }] = await Promise.all([
        fileDiff(before, after),
        import("@pierre/diffs/react"),
      ]);
      if (current && file.hunks.length) setLoaded({ Renderer: FileDiff, file });
    }
    // The complete, server-rendered paragraph review is always available.
    void load().catch(() => {
      if (current) setLoaded(undefined);
    });
    return () => {
      current = false;
      phone.removeEventListener("change", resize);
    };
  }, [before, after]);
  // Keep the renderer options stable while a drag is in progress. Pierre
  // redraws the entire file if a callback's identity changes.
  const startComment = useCallback(
    (range: SelectedLineRange, existing?: Draft) => {
      if (!loaded) return;
      const { file } = loaded;
      const lines = selectedRange(range);
      if (!lines || !inPatch(file, lines)) {
        setWarning("Choose lines on one side within the same change.");
        return;
      }
      if (editing && pending.current.trim()) {
        setWarning(
          "Save or cancel the current draft before selecting another line.",
        );
        return;
      }
      setWarning("");
      pending.current = existing?.body ?? "";
      setSelection(range);
      setEditing(existing ?? { ...lines, id: 0, body: "" });
    },
    [loaded, editing],
  );

  const tabs = (
    <div data-workspace-tabs>
      <Tabs
        label="Spec change"
        items={[
          { id: "diff", label: "Diff" },
          { id: "rendered", label: "Rendered" },
        ]}
        value={view}
        onChange={setView}
      />
    </div>
  );
  const header = (
    <div className={styles.tools}>
      {tabs}
      {source}
    </div>
  );
  const controls = target.review && (
    <ProposalControls
      review={target.review}
      drafts={drafts}
      editing={!!editing}
      onPosted={(sent) =>
        setDrafts((items) => items.filter((item) => !sent.includes(item)))
      }
    />
  );
  const preview = <div className={styles.rendered}>{rendered}</div>;
  if (!loaded)
    return (
      <>
        {header}
        {view === "rendered" ? preview : children}
        {controls}
      </>
    );
  const { Renderer, file } = loaded;

  function finishComment() {
    setEditing(undefined);
    pending.current = "";
    setWarning("");
    setSelection(null);
  }

  function save(body: string) {
    if (!editing || !inPatch(file, editing)) return;
    const id = editing.id;
    setDrafts((items) =>
      id
        ? items.map((item) => (item.id === id ? { ...editing, body } : item))
        : [...items, { ...editing, body, id: (items.at(-1)?.id ?? 0) + 1 }],
    );
    finishComment();
  }

  const selected = selectedRange(selection);
  const fallback = firstChange(file, "RIGHT") ?? firstChange(file, "LEFT");
  const mode = !before || !after ? "unified" : layout;
  const marks = drafts
    .filter((draft) => draft.id !== editing?.id)
    .map((draft) => ({ ...at(draft), metadata: draft }));
  if (editing) marks.push({ ...at(editing), metadata: editing });
  return (
    <div className={styles.viewer}>
      {header}
      {view === "diff" && !editing && fallback && (
        <Button
          size="sm"
          variant="ghost"
          className={styles.keyboardComment}
          onClick={() => startComment(selection ?? rangeOf(fallback))}
        >
          Add comment
        </Button>
      )}
      {drafts.length > 0 && (
        <div className={styles.batch}>
          <span>
            {drafts.length} local {drafts.length === 1 ? "draft" : "drafts"} ·
            Lost on reload
          </span>
          <CopyButton
            label="Copy feedback"
            value={copiedFeedback(target, drafts)}
          />
        </div>
      )}
      {view === "rendered" ? (
        preview
      ) : (
        <>
          {warning && <InlineAlert tone="warning">{warning}</InlineAlert>}
          <LineFallback fallback={children}>
            <Renderer<Draft>
              fileDiff={file}
              className={styles.source}
              options={{
                themeType: "dark",
                disableFileHeader: true,
                disableErrorHandling: true,
                diffStyle: mode === "split" ? "split" : "unified",
                diffIndicators: "bars",
                overflow: "wrap",
                hunkSeparators: "line-info",
                lineDiffType: "word-alt",
                enableLineSelection: true,
                lineHoverHighlight: "number",
                enableGutterUtility: true,
                onGutterUtilityClick: startComment,
                // selectedLines puts FileDiff in controlled mode. Both gutter
                // and line-number drags need their range echoed before release.
                onLineSelectionStart: setSelection,
                onLineSelectionChange: setSelection,
                onLineSelected: setSelection,
              }}
              selectedLines={selection}
              lineAnnotations={marks}
              renderAnnotation={({ metadata: draft }) => {
                const label = lineLabel(draft, target);
                if (draft.id === editing?.id)
                  return (
                    <DraftAnnotation
                      key={draft.id}
                      label={label}
                      initial={pending.current}
                      onInput={(message) => {
                        pending.current = message;
                      }}
                      onSave={save}
                      onCancel={finishComment}
                    />
                  );
                const active =
                  selected?.side === draft.side &&
                  selected.start === draft.start &&
                  selected.end === draft.end;
                return (
                  <SavedAnnotation
                    key={draft.id}
                    label={label}
                    message={draft.body}
                    selected={active}
                    editing={!!editing}
                    onToggle={() =>
                      setSelection(active ? null : rangeOf(draft))
                    }
                    onEdit={() => startComment(rangeOf(draft), draft)}
                    onDelete={() => {
                      if (active) setSelection(null);
                      setDrafts((items) =>
                        items.filter((item) => item.id !== draft.id),
                      );
                    }}
                  />
                );
              }}
            />
          </LineFallback>
        </>
      )}
      {controls}
    </div>
  );
}
