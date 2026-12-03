import {
  dedupeGeneratedDiagramSections,
  extractGeneratedDiagramSections,
  insertAfterSummary,
} from '../diagram_sections';

const diagram = (title: string) =>
  `## ${title}\n\nShort description.\n\n\`\`\`mermaid\nflowchart TD\n    A[Start] --> B[End]\n\`\`\`\n`;

const body = (...sections: string[]) => sections.join("\n");

describe('extractGeneratedDiagramSections', () => {
  it('removes a generated diagram section and returns it', () => {
    const md = body("## Summary\n\nDid things.\n", diagram("Flow v1"), "## Why\n\nBecause.\n");
    const { cleaned, removed } = extractGeneratedDiagramSections(md);
    expect(cleaned).not.toContain("mermaid");
    expect(cleaned).toContain("## Why");
    expect(cleaned).toContain("## Summary");
    expect(removed).toHaveLength(1);
    expect(removed[0]).toContain("## Flow v1");
  });

  it('removes every stacked diagram section (the duplicate case)', () => {
    const md = body("## Summary\n\nx\n", diagram("New"), diagram("Old"), "## Why\n\ny\n");
    const { cleaned, removed } = extractGeneratedDiagramSections(md);
    expect(removed).toHaveLength(2);
    expect(cleaned).not.toContain("mermaid");
  });

  it('leaves hand-written sections with extra prose alone', () => {
    const handWritten =
      "## Architecture\n\nIntro.\n\n```mermaid\ngraph TD\n A-->B\n```\n\nMore explanation after the diagram.\n";
    const { cleaned, removed } = extractGeneratedDiagramSections(body("## Summary\n\nx\n", handWritten));
    expect(removed).toHaveLength(0);
    expect(cleaned).toContain("More explanation after the diagram.");
  });

  it('does not treat a mermaid fence inside Summary as a generated section', () => {
    const md = "## Summary\n\nx\n\n```mermaid\ngraph TD\n A-->B\n```\n";
    expect(extractGeneratedDiagramSections(md).removed).toHaveLength(0);
  });

  it('ignores headings inside code fences', () => {
    const md = body("## Summary\n\nx\n", "## Diagram\n\n```mermaid\nflowchart TD\n## not a heading\n A-->B\n```\n");
    const { removed } = extractGeneratedDiagramSections(md);
    expect(removed).toHaveLength(1);
    expect(removed[0]).toContain("## not a heading");
  });

  it('makes no change when there is no mermaid', () => {
    const md = "## Summary\n\nx\n\n## Why\n\ny\n";
    const { cleaned, removed } = extractGeneratedDiagramSections(md);
    expect(cleaned).toBe(md);
    expect(removed).toHaveLength(0);
  });
});

describe('insertAfterSummary', () => {
  it('places the block after Summary only', () => {
    const out = insertAfterSummary("## Summary\n\nx\n\n## Why\n\ny\n", diagram("D"));
    expect(out.indexOf("## Summary")).toBeLessThan(out.indexOf("## D"));
    expect(out.indexOf("## D")).toBeLessThan(out.indexOf("## Why"));
  });
});

describe('dedupeGeneratedDiagramSections', () => {
  it('keeps only the first generated diagram section', () => {
    const md = body("## Summary\n\nx\n", diagram("New"), "## Why\n\ny\n", diagram("Old"));
    const out = dedupeGeneratedDiagramSections(md);
    expect(out.match(/```mermaid/g)).toHaveLength(1);
    expect(out).toContain("## New");
    expect(out).not.toContain("## Old");
    expect(out).toContain("## Why");
  });

  it('regenerating over a description that already has a diagram yields one diagram', () => {
    const previous = body("## Summary\n\nx\n", diagram("Old"), "## Why\n\ny\n");
    const { cleaned } = extractGeneratedDiagramSections(previous);
    const regenerated = insertAfterSummary(cleaned, diagram("New"));
    expect(regenerated.match(/```mermaid/g)).toHaveLength(1);
    expect(regenerated).toContain("## New");
  });
});
