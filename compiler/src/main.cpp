#include "atto/Diagnostics.hpp"
#include "atto/LLVMIRGenerator.hpp"
#include "atto/Lexer.hpp"
#include "atto/Parser.hpp"
#include "atto/SourceManager.hpp"
#include "atto/Token.hpp"

#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

static void printUsage() {
    std::cout << "Atto-Lang Intelligence Compiler (attoc) v0.1.0-m5\n"
              << "Usage: attoc [options] <source.atto>\n\n"
              << "Options:\n"
              << "  --version      Print compiler version and milestone status\n"
              << "  --help         Show this help message\n"
              << "  --lex          Tokenize source and print tokens\n"
              << "  --parse        Parse source and print AST summary\n"
              << "  --ast-json     Emit full AST as JSON\n"
              << "  --emit-llvm    Compile AST into LLVM IR (.ll)\n"
              << "  -o <file>      Write --emit-llvm output to file\n"
              << "  --check        Validate syntax and report diagnostics (default)\n"
              << "  --json         Emit structured JSON containing tokens, AST, LLVM IR, and diagnostics\n";
}

int main(int argc, char** argv) {
    if (argc < 2) {
        printUsage();
        return 1;
    }

    bool modeLex = false;
    bool modeAstJson = false;
    bool modeEmitLlvm = false;
    bool modeJsonBundle = false;
    std::string inputPath;
    std::string outputPath;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--version") {
            std::cout << "attoc 0.1.0 (C++20 Frontend + Textual LLVM IR Emitter"
#ifdef ATTO_HAS_LLVM
                      << " + LLVM Bitcode Writer"
#else
                      << "; LLVM Bitcode requires CMake -DATTO_ENABLE_LLVM=ON"
#endif
                      << ")\n";
            return 0;
        } else if (arg == "--help" || arg == "-h") {
            printUsage();
            return 0;
        } else if (arg == "--lex") {
            modeLex = true;
        } else if (arg == "--ast-json") {
            modeAstJson = true;
        } else if (arg == "--emit-llvm") {
            modeEmitLlvm = true;
        } else if (arg == "--json") {
            modeJsonBundle = true;
        } else if (arg == "-o" && i + 1 < argc) {
            outputPath = argv[++i];
        } else if (arg == "--check" || arg == "--parse") {
            // default check/parse path
        } else if (!arg.empty() && arg[0] == '-') {
            std::cerr << "Unknown option: " << arg << "\n";
            return 1;
        } else {
            inputPath = arg;
        }
    }

    if (inputPath.empty()) {
        std::cerr << "Error: missing <source.atto> file path\n";
        return 1;
    }

    atto::SourceManager sm;
    std::string loadError;
    auto fileId = sm.loadFile(inputPath, loadError);
    if (!fileId) {
        if (modeJsonBundle) {
            std::cout << "{\"ok\":false,\"error\":\"" << atto::jsonEscape(loadError) << "\"}\n";
        } else {
            std::cerr << loadError << "\n";
        }
        return 1;
    }

    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(*fileId, sm, diag);
    std::vector<atto::Token> tokens = lexer.tokenize();

    atto::Parser parser(tokens, diag);
    auto program = parser.parseProgram();

    atto::LLVMIRModuleResult llvmResult;
    if (program && !diag.hasErrors() && (modeEmitLlvm || modeJsonBundle)) {
        atto::LLVMIRGenerator codegen(diag);
        llvmResult = codegen.generate(*program, inputPath);
    }

    if (modeJsonBundle) {
        std::ostringstream oss;
        oss << "{\"ok\":" << (diag.hasErrors() ? "false" : "true") << ","
            << "\"compiler\":\"attoc 0.1.0 (C++20)\","
            << "\"file\":\"" << atto::jsonEscape(inputPath) << "\","
            << "\"tokenCount\":" << tokens.size() << ","
            << "\"errorCount\":" << diag.errorCount() << ","
            << "\"llvmBitcodeSupported\":" << (llvmResult.bitcodeSupported ? "true" : "false") << ","
            << "\"llvmIr\":\"" << atto::jsonEscape(llvmResult.llvmIr) << "\","
            << "\"tokens\":[";
        for (size_t i = 0; i < tokens.size(); ++i) {
            if (i > 0) oss << ",";
            oss << atto::tokenToJson(tokens[i]);
        }
        oss << "],\"ast\":" << (program ? program->toJson() : "null") << ","
            << "\"diagnostics\":" << diag.toJson(sm) << "}\n";
        std::cout << oss.str();
        return diag.hasErrors() ? 2 : 0;
    }

    if (modeLex) {
        for (const auto& tok : tokens) {
            std::cout << tok.span.start.line << ":" << tok.span.start.column
                      << "\t" << atto::tokenKindName(tok.kind)
                      << "\t" << tok.lexeme << "\n";
        }
    } else if (modeAstJson) {
        std::cout << (program ? program->toJson() : "null") << "\n";
    } else if (modeEmitLlvm && !diag.hasErrors()) {
        if (!outputPath.empty()) {
            std::ofstream out(outputPath, std::ios::out | std::ios::binary);
            if (!out) {
                std::cerr << "Failed to open output file: " << outputPath << "\n";
                return 1;
            }
            out << llvmResult.llvmIr;
            std::cout << "Wrote LLVM IR to " << outputPath << "\n";
        } else {
            std::cout << llvmResult.llvmIr;
        }
    }

    if (!diag.diagnostics().empty()) {
        std::cerr << diag.formatText(sm);
    }

    if (diag.hasErrors()) {
        return 2;
    }

    if (!modeLex && !modeAstJson && !modeEmitLlvm) {
        std::cout << "OK: " << inputPath << " ("
                  << tokens.size() << " tokens, "
                  << program->functions.size() << " functions, "
                  << program->structs.size() << " structs)\n";
    }
    return 0;
}
