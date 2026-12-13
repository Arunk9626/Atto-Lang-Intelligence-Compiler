# Atto-Lang Intelligence Compiler — Technical Architecture & Engineering Plan

**Project:** Atto-Lang Intelligence Compiler (`attoc`)  
**Tagline:** One Language. Multiple Platforms.  
**Current Milestone:** Milestone 1 & 2 — Language Specification, Repository Foundation, C++20 Lexer, Token System, Parser, and AST  

---

## A. Technical Architecture Overview

AttoLang separates concerns into four independent layers so the compiler remains portable across CLI, Desktop IDE (Qt 6), and isolated Cloud Compiler workers:

1. **Compiler Frontend (`compiler/`) — C++20**
   - `SourceManager`: UTF-8 source buffer ownership, line/column offset indexing, and diagnostic snippet slicing.
   - `DiagnosticsEngine`: Deterministic error/warning/note reporting with spans, error codes (`ATTO-E0xxx`), and JSON export.
   - `Lexer` & `Token`: Maximal-munch lexical scanner producing typed tokens (`TokenKind`) with exact `SourceSpan`s.
   - `Parser` & `AST`: Recursive-descent + precedence-climbing parser yielding an immutable-friendly AST tree (`ProgramNode`) independent of any backend.
   - *(Planned M3–M4)* `SymbolTable`, `SemanticAnalyzer`, `TypeChecker`, and `AttoIR`.
2. **Backend & Native Codegen *(Planned M5–M6)* — LLVM 18**
   - `LLVMIRGen` lowers `AttoIR` into `llvm::Module` without leaking LLVM types into the frontend AST.
   - `LLVMOptimizer` runs `PassBuilder` optimization pipelines (`-O0` to `-O3`).
   - `NativeCodeGen` emits ELF (Linux) and COFF/PE (Windows) object files and invokes `lld` / system linker.
3. **Runtime & Standard Library *(Planned M7)* — C / C++20 ABI**
   - Explicit C-compatible runtime ABI (`atto_rt_*`) for memory management, UTF-8 strings, dynamic arrays, and I/O.
4. **Developer Ecosystem & Web IDE (`server.ts`, `src/`)**
   - Express backend executing the compiled C++20 `attoc` binary inside isolated temporary directories with strict timeouts and zero execution of arbitrary user binaries.
   - React + TypeScript + Monaco Editor (custom `attolang` Monarch grammar) + Multi-Agent AI Orchestration powered by `@google/genai`.

---

## B. Compiler Module Design

| Module | Header / Source | Responsibility | Status |
| :--- | :--- | :--- | :--- |
| SourceManager | `include/atto/SourceManager.hpp` | File loading, byte-to-line/col mapping, snippet lookup | Implemented (C++20) |
| Diagnostics | `include/atto/Diagnostics.hpp` | Error/Warning codes, spans, text & JSON formatting | Implemented (C++20) |
| Token System | `include/atto/Token.hpp` | `TokenKind` enum, keyword table, token metadata | Implemented (C++20) |
| Lexer | `include/atto/Lexer.hpp` | Scanning `.atto` source, strings, escapes, comments, numbers | Implemented (C++20) |
| AST | `include/atto/Ast.hpp` | Declarations, statements, expressions, JSON serializer | Implemented (C++20) |
| Parser | `include/atto/Parser.hpp` | Recursive-descent + precedence parser, error recovery | Implemented (C++20) |
| CLI Driver | `src/main.cpp` | `attoc` CLI (`--lex`, `--parse`, `--ast-json`, `--check`) | Implemented (C++20) |
| Semantic & Types | `SemanticAnalyzer`, `TypeChecker` | Scope resolution, inference, mutability checks | Planned (M3–M4) |
| AttoIR & LLVM | `IRGen`, `LLVMBackend` | Target-independent IR & LLVM 18 lowering | Planned (M5–M6) |

---

## C. Monorepo Directory Structure

```text
attolang/
├── CMakeLists.txt                  # Root CMake (C++20, pinned LLVM 18 toggle, GoogleTest)
├── compiler/
│   ├── CMakeLists.txt              # libatto_frontend + attoc + atto_tests
│   ├── Makefile                    # Direct g++/clang++ C++20 fallback build
│   ├── include/atto/               # SourceManager, Diagnostics, Token, Lexer, Ast, Parser
│   ├── src/                        # C++20 compiler implementation
│   └── tests/                      # C++20 unit & integration test suite
├── examples/                       # Validated .atto source files
├── docs/                           # Language Spec v0.1 & Technical Architecture
├── .github/workflows/ci.yml        # Linux & Windows CI matrix
├── server.ts                       # Express API + C++ attoc runner + Multi-Agent orchestration
└── src/                            # React + Monaco Web IDE
```

---

## D. CMake & LLVM Integration Plan

- **Pinned LLVM Release:** LLVM `18.1.8` (`find_package(LLVM 18.1 CONFIG)`).
- **Frontend Decoupling:** `atto_frontend` links zero LLVM headers. `ATTO_ENABLE_LLVM=OFF` builds the full frontend, CLI, and unit tests cleanly; `ATTO_ENABLE_LLVM=ON` enables `atto_llvm_backend` in Milestone 5.
- **Generators:** Ninja (`cmake -G Ninja -B build -DCMAKE_CXX_STANDARD=20`).

---

## E. Windows & Linux Build Strategy

- **Linux:** Clang 17+ / GCC 12+, Ninja, `lld`, libstdc++ or libc++, tested on Ubuntu 22.04/24.04.
- **Windows:** MSVC 2022 (`cl.exe` `/std:c++20`) or Clang-cl, Ninja, prebuilt LLVM 18 Windows SDK, tested on `windows-2022`.

---

## F. Web IDE & Multi-Agent Architecture

- **Monaco Editor:** Custom Monarch tokenizer (`attolang`), completion provider, and live error markers mapped from `attoc --check --json` diagnostics.
- **Multi-Agent System:** Five specialized Gemini agents (`architect`, `compiler`, `codegen`, `llvm`, `qa`) plus an automated `Synthesize -> Real C++ Parse -> Repair -> Review` pipeline backed by `/api/agents/*`.

---

## G. 180-Day Roadmap & Priority Backlog

- **Days 1–30 (M1–M2):** Spec v0.1, Monorepo, CMake, C++20 Lexer, Token System, Parser, AST, Test Suite *(Active)*.
- **Days 31–60 (M3–M4):** Symbol Table, Semantic Analyzer, Type Inference, Generics & Traits checking.
- **Days 61–105 (M5–M6):** AttoIR, LLVM 18 IR Generator, Optimizer passes, ELF/PE native binaries.
- **Days 106–135 (M7–M8):** Runtime ABI (`atto_rt`), `core`/`strings`/`math`/`collections`, `atto` CLI, LSP server.
- **Days 136–180 (M9–M12):** Isolated Cloud Sandbox (nsjail/Docker), Firebase Auth + Firestore cloud workspaces, Qt 6 Desktop IDE, Package Manager (`atto.toml` + lockfile).
