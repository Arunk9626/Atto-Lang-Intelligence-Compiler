import { jsPDF } from 'jspdf';

export interface GuideSection {
  id: string;
  title: string;
  summary: string;
  paragraphs: string[];
  codeTitle?: string;
  code?: string;
  bullets?: string[];
}

export const LEARNING_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: '1. Getting Started with Atto-Lang (.atto)',
    summary: 'Program entry point, app declaration, and basic output.',
    paragraphs: [
      'Atto-Lang is a statically typed, compiled general-purpose programming language ("One Language. Multiple Platforms."). Every Atto-Lang source file uses the .atto extension and begins with an app header followed by typed declarations and a main() entry function.',
      'The C++20 compiler frontend (attoc) tokenizes source buffers into exact spans, builds an Abstract Syntax Tree (AST), validates lexical and syntactic rules, and lowers AST nodes into LLVM 18 SSA Intermediate Representation (.ll).',
    ],
    codeTitle: 'examples/hello.atto',
    code: `app "HelloAtto"

fn main() -> Void {
    let name: String = "AttoLang"
    print("Welcome to " + name)
}`,
  },
  {
    id: 'types-variables',
    title: '2. Primitive Types, Variables & Constants',
    summary: 'Static type annotations, mutable let bindings, and immutable const declarations.',
    paragraphs: [
      'Atto-Lang supports core primitive types: Int (64-bit signed integer), Float (64-bit floating-point), Bool (true / false), String (UTF-8 string), and Void (empty return type).',
      'Use let for mutable local bindings and const for immutable bindings. Reassigning a const binding triggers an ATTO-E3001 diagnostic during LLVM IR lowering.',
    ],
    codeTitle: 'Variable & Constant Declarations',
    code: `fn calculate_metrics() -> Int {
    const max_limit: Int = 100
    let counter: Int = 10
    let ratio: Float = 2.5
    let active: Bool = true
    let label: String = "Kernel"
    counter = counter + 5
    return counter
}`,
  },
  {
    id: 'functions-control-flow',
    title: '3. Functions, Conditions & Loops',
    summary: 'Typed function signatures, recursion, if/else branches, and while loops.',
    paragraphs: [
      'Functions are declared with the fn keyword (or async fn for asynchronous routines), typed parameters in the form name: Type, and an explicit return type arrow -> ReturnType.',
      'Control flow uses braced blocks with if / else conditionals and while loops. Operator precedence follows standard arithmetic, comparison, logical, and assignment rules.',
    ],
    codeTitle: 'examples/fibonacci.atto',
    code: `app "Fibonacci"

fn fib(n: Int) -> Int {
    if n <= 1 {
        return n
    } else {
        return fib(n - 1) + fib(n - 2)
    }
}

fn main() -> Void {
    let i: Int = 0
    while i < 8 {
        print(fib(i))
        i = i + 1
    }
}`,
  },
  {
    id: 'structs-methods',
    title: '4. Structs, Methods & Collections',
    summary: 'Composite data types with typed fields, attached methods, and array literals.',
    paragraphs: [
      'Custom data structures are defined with struct or class blocks containing typed fields and member fn declarations. Fields are lowered into named LLVM struct types (%struct.Name) with deterministic field indexing.',
      'Arrays can be initialized inline using bracket literals such as [1, 2, 3] and passed to functions or runtime helpers.',
    ],
    codeTitle: 'examples/structs.atto',
    code: `app "Geometry"

struct Vector2 {
    x: Float
    y: Float

    fn length_sq() -> Float {
        return x * x + y * y
    }
}

fn main() -> Void {
    let values: Int = [1, 2, 3]
    print("Struct compiled")
}`,
  },
  {
    id: 'compiler-llvm-cli',
    title: '5. C++20 Compiler Pipeline & LLVM 18 IR CLI',
    summary: 'How attoc compiles .atto code and inspects tokens, AST, and LLVM IR.',
    paragraphs: [
      'The Atto-Lang Intelligence Compiler separates its C++20 frontend (SourceManager, Lexer, Parser, Ast, Diagnostics) from the LLVMIRGenerator backend. Use the Workbench bottom tabs (Diagnostics, Token Stream, AST Explorer, LLVM IR, Compiler Output) or invoke attoc directly from the command line.',
    ],
    bullets: [
      'attoc --check <file.atto>      Validate lexical and syntactic grammar (default mode)',
      'attoc --lex <file.atto>        Print token stream with line:column spans',
      'attoc --ast-json <file.atto>   Dump full recursive-descent AST as JSON',
      'attoc --emit-llvm <file.atto>  Emit textual LLVM 18 SSA IR (.ll) with opaque pointers (ptr)',
      'attoc --json <file.atto>       Emit bundled tokens, AST, LLVM IR, and diagnostics JSON',
    ],
  },
  {
    id: 'ide-agents-github',
    title: '6. Multi-Agent Studio, Diagnostics & GitHub Sync',
    summary: 'Collaborating with specialist compiler agents and syncing projects to GitHub.',
    paragraphs: [
      'The Agents tab connects four specialized compiler assistants (Lexer Agent, Parser Agent, Typechecker Agent, and LLVM CodeGen Agent) to your live C++20 attoc output. Every suggested code edit is automatically re-checked by attoc before you apply it to the Monaco Editor.',
      'Use the GitHub tab to authenticate with GitHub OAuth 2.0, create a repository, and push your C++20 compiler sources, LLVM IR generator, documentation, and .atto programs in a single commit.',
    ],
    bullets: [
      'ATTO-E1xxx: Lexical errors (unterminated strings, invalid escape sequences, unknown characters)',
      'ATTO-E2xxx: Syntax & parser recovery errors (missing braces, unexpected tokens, invalid types)',
      'ATTO-E3xxx: Codegen / semantic diagnostics (e.g., ATTO-E3001 const reassignment)',
    ],
  },
];

function applyPdfFooters(doc: jsPDF, subtitle: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.line(16, pageHeight - 15, pageWidth - 16, pageHeight - 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Atto-Lang Intelligence Compiler · ${subtitle}`, 16, pageHeight - 10.5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 16, pageHeight - 10.5, {
      align: 'right',
    });
    doc.setFontSize(6.8);
    doc.text(
      'Authored by Arun Kumar | Original concept, design and development. All rights reserved. Unauthorized copying, reproduction or distribution is prohibited.',
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' },
    );
  }
}

export function downloadLearningGuidePdf(): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxTextWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 18;
    }
  };

  // Cover / Banner Header
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(margin, y, maxTextWidth, 34, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Atto-Lang Intelligence Compiler', margin + 6, y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(199, 210, 254);
  doc.text('Learning Guide & Help Reference (v0.1.0)', margin + 6, y + 18.5);
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text('One Language. Multiple Platforms.', margin + 6, y + 26.5);
  y += 42;

  for (const section of LEARNING_GUIDE_SECTIONS) {
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(30, 58, 138);
    doc.text(section.title, margin, y);
    y += 5.5;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const sumLines = doc.splitTextToSize(section.summary, maxTextWidth) as string[];
    doc.text(sumLines, margin, y);
    y += sumLines.length * 4.5 + 2;

    for (const para of section.paragraphs) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(para, maxTextWidth) as string[];
      ensureSpace(lines.length * 4.5 + 3);
      doc.text(lines, margin, y);
      y += lines.length * 4.5 + 2.5;
    }

    if (section.bullets && section.bullets.length > 0) {
      for (const b of section.bullets) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        const bLines = doc.splitTextToSize(`• ${b}`, maxTextWidth - 4) as string[];
        ensureSpace(bLines.length * 4.2 + 2);
        doc.text(bLines, margin + 2, y);
        y += bLines.length * 4.2 + 1.2;
      }
      y += 2;
    }

    if (section.code) {
      const codeLines = section.code.split('\n');
      const blockHeight = codeLines.length * 4.2 + (section.codeTitle ? 9 : 6);
      ensureSpace(blockHeight + 4);

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, maxTextWidth, blockHeight, 1.5, 1.5, 'FD');

      let codeY = y + 5;
      if (section.codeTitle) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(section.codeTitle, margin + 4, codeY);
        codeY += 4.5;
      }

      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      for (const cl of codeLines) {
        doc.text(cl, margin + 4, codeY);
        codeY += 4.2;
      }
      y += blockHeight + 5;
    }

    y += 3;
  }

  applyPdfFooters(doc, 'Learning PDF Guide');
  doc.save('Atto-Lang_Intelligence_Compiler_Learning_Guide.pdf');
}

export function downloadTextDocumentPdf(title: string, content: string, outputName: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;
  let y = 18;

  doc.setFillColor(30, 41, 59);
  doc.roundedRect(margin, y, maxWidth, 24, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Atto-Lang Intelligence Compiler — Help Document', margin + 5, y + 9);
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(199, 210, 254);
  doc.text(title, margin + 5, y + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text('One Language. Multiple Platforms.', margin + 5, y + 21);
  y += 31;

  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  const rawLines = content.split(/\r?\n/);
  for (const raw of rawLines) {
    const wrapped = raw.length === 0 ? [''] : (doc.splitTextToSize(raw, maxWidth) as string[]);
    for (const line of wrapped) {
      if (y > pageHeight - 19) {
        doc.addPage();
        y = 18;
      }
      doc.text(line, margin, y);
      y += 4.2;
    }
  }

  applyPdfFooters(doc, title);
  const safeFile = outputName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '') || 'AttoLang_Help';
  doc.save(`${safeFile}.pdf`);
}
