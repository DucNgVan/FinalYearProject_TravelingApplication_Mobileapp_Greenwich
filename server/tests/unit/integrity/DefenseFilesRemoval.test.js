const fs = require('fs');
const path = require('path');

describe('TDD RED: Complete Removal of Thesis Defense, Academic Docs & Push Schedule Bloat', () => {
  const rootDir = path.resolve(__dirname, '../../../../');

  test('RED-DEFENSE-REMOVAL-01: docs/05-Code-Architecture-And-Defense-Guide.md must be permanently removed', () => {
    const defenseGuidePath = path.join(rootDir, 'docs', '05-Code-Architecture-And-Defense-Guide.md');
    expect(fs.existsSync(defenseGuidePath)).toBe(false);
  });

  test('RED-DEFENSE-REMOVAL-02: client/preview/defense-slides.html must be permanently removed', () => {
    const defenseSlidesPath = path.join(rootDir, 'client', 'preview', 'defense-slides.html');
    expect(fs.existsSync(defenseSlidesPath)).toBe(false);
  });

  test('RED-DEFENSE-REMOVAL-03: doc_mind/ directory must be completely eradicated', () => {
    const docMindDir = path.join(rootDir, 'doc_mind');
    expect(fs.existsSync(docMindDir)).toBe(false);
  });

  test('RED-CLEANUP-01: Academic thesis folders, push scripts & old preview mockups are removed while core runtime & skills remain intact', () => {
    const removedPaths = [
      'documentation',
      'scripts',
      'PROJECT_OVERVIEW.md',
      'docs/01-BRD.md',
      'docs/02-PRD-SRS.md',
      'docs/03-TechSpec-SAD.md',
      'docs/04-UX-UI-Design-System.md',
      'docs/master-presentation-demo-script.md',
      'docs/curriculum',
      'docs/code_explain',
      'client/preview/index.html',
      'client/preview/nomadix-archify-hub.html',
    ];
    for (const rel of removedPaths) {
      expect({ path: rel, exists: fs.existsSync(path.join(rootDir, rel)) }).toEqual({
        path: rel,
        exists: false,
      });
    }

    // Core runtime assets MUST remain intact
    expect(fs.existsSync(path.join(rootDir, 'client/preview/admin.html'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'docs/architecture/social-travel-platform-architecture.md'))).toBe(true);
  });
});
