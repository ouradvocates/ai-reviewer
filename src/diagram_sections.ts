/**
 * Helpers that keep exactly one AI-generated diagram section in a PR description.
 *
 * Every push (`synchronize`) re-runs the description fill. The previous run's
 * diagram section is part of the current description, so the LLM preserves it
 * and `fillPRTemplate` then inserted a freshly generated one as well, which
 * duplicated the diagram on each push. These helpers pull the previously
 * generated diagram sections out of the description before the LLM sees it, so
 * the new diagram replaces them instead of stacking on top of them.
 *
 * Pure string functions with no imports so they are trivial to unit test.
 */

const FENCE = /^\s*```/;
const MERMAID_FENCE = /^\s*```\s*mermaid\b/i;
const H2 = /^##\s+\S/;

export interface ExtractedDiagramSections {
  /** Description with generated diagram sections removed. */
  cleaned: string;
  /** The removed sections (each starts with its `## heading`), in order. */
  removed: string[];
}

interface Section {
  /** Lines of the section, including its `## heading` line when present. */
  lines: string[];
  heading: string | null;
}

function splitSections(markdown: string): Section[] {
  const sections: Section[] = [];
  let current: Section = { lines: [], heading: null };
  let inFence = false;

  for (const line of markdown.split("\n")) {
    if (FENCE.test(line)) {
      inFence = !inFence;
    }
    if (!inFence && H2.test(line) && !FENCE.test(line)) {
      if (current.lines.length > 0) sections.push(current);
      current = { lines: [line], heading: line.replace(/^##\s+/, "").trim() };
      continue;
    }
    current.lines.push(line);
  }
  if (current.lines.length > 0) sections.push(current);
  return sections;
}

/**
 * True for a section shaped like `formatDiagramForMarkdown` output:
 * `## Title`, at most one short description paragraph, then one mermaid fence
 * and nothing else. Anything with extra prose or several diagrams is treated as
 * hand-written content and left alone.
 */
function isGeneratedDiagramSection(section: Section): boolean {
  if (!section.heading || /^summary$/i.test(section.heading)) return false;

  const body = section.lines.slice(1);
  let mermaidFences = 0;
  let inFence = false;
  let seenFence = false;
  let textParagraphsBeforeFence = 0;
  let inParagraph = false;

  for (const line of body) {
    if (!inFence && MERMAID_FENCE.test(line)) {
      mermaidFences += 1;
      inFence = true;
      seenFence = true;
      inParagraph = false;
      continue;
    }
    if (FENCE.test(line)) {
      // Closing fence (or a non-mermaid fence, which disqualifies the section).
      if (!inFence) return false;
      inFence = false;
      continue;
    }
    if (inFence) continue;

    if (line.trim() === "") {
      inParagraph = false;
      continue;
    }
    // Non-blank text outside the fence.
    if (seenFence) return false; // prose after the diagram
    if (!inParagraph) {
      textParagraphsBeforeFence += 1;
      inParagraph = true;
    }
  }

  return mermaidFences === 1 && !inFence && textParagraphsBeforeFence <= 1;
}

export function extractGeneratedDiagramSections(markdown: string): ExtractedDiagramSections {
  if (!markdown || !/```\s*mermaid/i.test(markdown)) {
    return { cleaned: markdown || "", removed: [] };
  }

  const kept: string[] = [];
  const removed: string[] = [];
  for (const section of splitSections(markdown)) {
    if (isGeneratedDiagramSection(section)) {
      removed.push(section.lines.join("\n").replace(/\s+$/, ""));
    } else {
      kept.push(section.lines.join("\n"));
    }
  }

  const cleaned = kept.join("\n").replace(/\n{3,}/g, "\n\n");
  return { cleaned, removed };
}

/**
 * Insert `block` as its own section right after the `## Summary` section, or at
 * the top when there is no summary.
 */
export function insertAfterSummary(markdown: string, block: string): string {
  const summaryIndex = markdown.indexOf("## Summary");
  if (summaryIndex === -1) {
    return block + markdown;
  }
  const nextSectionIndex = markdown.indexOf("\n## ", summaryIndex + 10);
  const insertIndex = nextSectionIndex !== -1 ? nextSectionIndex : markdown.length;
  return markdown.slice(0, insertIndex) + "\n" + block + markdown.slice(insertIndex);
}

/**
 * Final guard on the generated description: keep at most one generated diagram
 * section (the first, which is the newest because it is inserted right after
 * the summary). Protects against the LLM re-emitting an old diagram anyway.
 */
export function dedupeGeneratedDiagramSections(markdown: string): string {
  const sections = splitSections(markdown);
  let seen = false;
  const out: string[] = [];
  for (const section of sections) {
    if (isGeneratedDiagramSection(section)) {
      if (seen) continue;
      seen = true;
    }
    out.push(section.lines.join("\n"));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
