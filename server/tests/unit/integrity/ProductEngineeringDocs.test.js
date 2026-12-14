const fs = require('fs');
const path = require('path');

describe('TD-124: 4-Phase Product & Engineering Documentation Suite + Updated Root README', () => {
  const rootDir = path.resolve(__dirname, '../../../../');
  const docsRoot = path.join(rootDir, 'docs', 'product-engineering');

  const requiredDocs = [
    {
      relPath: 'README.md',
      minLength: 2000,
      requiredPatterns: [
        /01-ideation-and-discovery/i,
        /02-product-definition/i,
        /03-ux-ui-design/i,
        /04-system-and-technical-design/i,
        /TD-123/i,
        /Privacy-First/i,
      ],
    },
    // Phase 1: Ideation & Discovery
    {
      relPath: '01-ideation-and-discovery/01-project-charter.md',
      minLength: 2500,
      requiredPatterns: [/In-Scope/i, /Out-of-Scope/i, /Stakeholder/i, /Nomadix/i],
    },
    {
      relPath: '01-ideation-and-discovery/02-business-case-and-feasibility.md',
      minLength: 2500,
      requiredPatterns: [/ROI/i, /Duffel/i, /Nuit[eé]e|LiteAPI/i, /GDPR|PCI-DSS/i],
    },
    {
      relPath: '01-ideation-and-discovery/03-user-research-and-journey-map.md',
      minLength: 2500,
      requiredPatterns: [/Persona/i, /Pain Point/i, /Journey Map/i, /VIEWER/i],
    },
    {
      relPath: '01-ideation-and-discovery/04-poc-report.md',
      minLength: 2500,
      requiredPatterns: [
        /Polyglot/i,
        /5-Agent/i,
        /O\(N\s*\\?log\s*N\)/i,
        /ZRH/i,
        /RAG/i,
      ],
    },
    // Phase 2: Product Definition
    {
      relPath: '02-product-definition/01-prd.md',
      minLength: 3000,
      requiredPatterns: [/KPI/i, /MoSCoW|P0/i, /Blueprint/i, /AI Support/i],
    },
    {
      relPath: '02-product-definition/02-brd-and-srs.md',
      minLength: 3000,
      requiredPatterns: [/BRD/i, /FR-\d+/i, /NFR-\d+/i, /OWNER/i, /EDITOR/i, /VIEWER/i],
    },
    {
      relPath: '02-product-definition/03-user-stories-and-acceptance-criteria.md',
      minLength: 3000,
      requiredPatterns: [/As a/i, /I want/i, /So that/i, /Given/i, /When/i, /Then/i, /Edge Case/i],
    },
    // Phase 3: UX/UI Design
    {
      relPath: '03-ux-ui-design/01-information-architecture-and-user-flows.md',
      minLength: 2500,
      requiredPatterns: [/Sitemap/i, /```mermaid/i, /flowchart/i, /Empty State|Trạng thái trống/i],
      requireMermaid: true,
    },
    {
      relPath: '03-ux-ui-design/02-wireframes-and-prototype-spec.md',
      minLength: 2500,
      requiredPatterns: [/Low-Fidelity/i, /High-Fidelity/i, /Figma/i],
    },
    {
      relPath: '03-ux-ui-design/03-design-system-and-ui-style-guide.md',
      minLength: 2500,
      requiredPatterns: [/#0E1B2C/i, /#121316/i, /Lucide/i, /Typography/i, /Spacing/i],
    },
    // Phase 4: System & Technical Design (SAD / HLD: C4 + 4+1)
    {
      relPath: '04-system-and-technical-design/01-sad-hld-c4-model.md',
      minLength: 3500,
      requiredPatterns: [
        /Level 1/i,
        /Level 2/i,
        /Level 3/i,
        /Level 4/i,
        /```mermaid/i,
        /classDiagram|sequenceDiagram/i,
      ],
      requireMermaid: true,
    },
    {
      relPath: '04-system-and-technical-design/02-sad-hld-4-plus-1-views.md',
      minLength: 3500,
      requiredPatterns: [
        /Logical View/i,
        /Process View/i,
        /Development View/i,
        /Physical View/i,
        /\+1 Scenario/i,
        /erDiagram/i,
        /sequenceDiagram/i,
      ],
      requireMermaid: true,
    },
  ];

  test('DOC-SUITE-01: All 13 product & engineering documents exist with substantive content and required sections', () => {
    for (const doc of requiredDocs) {
      const fullPath = path.join(docsRoot, doc.relPath);
      expect({ file: doc.relPath, exists: fs.existsSync(fullPath) }).toEqual({
        file: doc.relPath,
        exists: true,
      });

      const content = fs.readFileSync(fullPath, 'utf8');
      expect(content.length).toBeGreaterThanOrEqual(doc.minLength);

      for (const pattern of doc.requiredPatterns) {
        expect({ file: doc.relPath, pattern: String(pattern), matched: pattern.test(content) }).toEqual({
          file: doc.relPath,
          pattern: String(pattern),
          matched: true,
        });
      }
    }
  });

  test('DOC-SUITE-02: All Mermaid diagrams use supported syntax without raw HTML tags in labels', () => {
    const mermaidDocs = requiredDocs.filter((d) => d.requireMermaid);
    for (const doc of mermaidDocs) {
      const fullPath = path.join(docsRoot, doc.relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      const content = fs.readFileSync(fullPath, 'utf8');
      const blocks = [...content.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);
      expect(blocks.length).toBeGreaterThanOrEqual(2);

      for (const block of blocks) {
        expect(block).not.toMatch(/<\/?(br|b|i|div|span|p|strong|em)\b/i);
        expect(block.trim()).toMatch(
          /^(flowchart|graph|sequenceDiagram|stateDiagram|stateDiagram-v2|classDiagram|erDiagram|xychart-beta)\b/
        );
      }
    }
  });

  test('DOC-SUITE-03: Root README.md reflects current production architecture and links to docs/product-engineering/', () => {
    const readmePath = path.join(rootDir, 'README.md');
    expect(fs.existsSync(readmePath)).toBe(true);
    const readme = fs.readFileSync(readmePath, 'utf8');

    // Must remove stale Week 1 claims and dead ./documentation/ links
    expect(readme).not.toMatch(/Week 1 Complete/i);
    expect(readme).not.toMatch(/\.\/documentation\//i);
    expect(readme).not.toMatch(/Amadeus Flight Offers API/i);
    expect(readme).not.toMatch(/Verified Community Q&A Forum/i);

    // Must point to the new 4-phase documentation suite and real current stack
    expect(readme).toMatch(/docs\/product-engineering\/README\.md/i);
    expect(readme).toMatch(/Privacy-First/i);
    expect(readme).toMatch(/5-Agent/i);
    expect(readme).toMatch(/Duffel/i);
    expect(readme).toMatch(/Nuit[eé]e|LiteAPI/i);
    expect(readme).toMatch(/Mapbox/i);
    expect(readme).toMatch(/Socket\.IO/i);
    expect(readme).toMatch(/Cloudflare R2/i);
    expect(readme).toMatch(/AI Support/i);
  });
});
