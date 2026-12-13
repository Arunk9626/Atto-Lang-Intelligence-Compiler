#include "atto/Ast.hpp"
#include "atto/Diagnostics.hpp"
#include "atto/LLVMIRGenerator.hpp"
#include "atto/Lexer.hpp"
#include "atto/Parser.hpp"
#include "atto/SourceManager.hpp"
#include "atto/Token.hpp"

#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

struct TestResult {
    std::string name;
    bool passed;
    std::string detail;
};

std::vector<TestResult> g_results;

#define ATTO_ASSERT(cond, msg) \
    do { \
        if (!(cond)) { \
            throw std::runtime_error(msg); \
        } \
    } while (false)

template <typename Fn>
void runTest(const std::string& name, Fn&& fn) {
    try {
        fn();
        g_results.push_back({name, true, "ok"});
        std::cout << "[PASS] " << name << "\n";
    } catch (const std::exception& ex) {
        g_results.push_back({name, false, ex.what()});
        std::cout << "[FAIL] " << name << ": " << ex.what() << "\n";
    }
}

void testSourceManagerLocations() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("test.atto", "app \"Hello\"\nfn main() -> Void {\n}\n");
    auto loc = sm.getLocation(id, 12);
    ATTO_ASSERT(loc.line == 2, "Expected offset 12 on line 2");
    ATTO_ASSERT(loc.column == 1, "Expected offset 12 at column 1");
    ATTO_ASSERT(sm.getLineText(id, 1) == "app \"Hello\"", "Expected exact line 1 text");
}

void testLexerKeywordsLiteralsAndComments() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("lex.atto", R"(
// Single line comment
/* Nested /* block */ comment */
app "HelloAtto"
fn add(a: Int, b: Float) -> Float {
    let msg: String = "Hi\n\"Atto\""
    return a + 3.14
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();

    ATTO_ASSERT(!diag.hasErrors(), "Valid lexical input should not produce errors");
    ATTO_ASSERT(tokens[0].kind == atto::TokenKind::KwApp, "First token should be KwApp");
    ATTO_ASSERT(tokens[1].kind == atto::TokenKind::StringLiteral && tokens[1].literalValue == "HelloAtto", "Expected HelloAtto string");
    ATTO_ASSERT(tokens[2].kind == atto::TokenKind::KwFn, "Expected KwFn");
    ATTO_ASSERT(tokens.back().kind == atto::TokenKind::Eof, "Last token must be Eof");

    bool foundFloat = false;
    bool foundEscapedStr = false;
    for (const auto& t : tokens) {
        if (t.kind == atto::TokenKind::FloatLiteral && t.literalValue == "3.14") foundFloat = true;
        if (t.kind == atto::TokenKind::StringLiteral && t.literalValue == "Hi\n\"Atto\"") foundEscapedStr = true;
    }
    ATTO_ASSERT(foundFloat, "Expected float literal 3.14");
    ATTO_ASSERT(foundEscapedStr, "Expected decoded string escapes");
}

void testLexerDiagnostics() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("bad_lex.atto", "let x = \"unterminated\nlet y = @");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    (void)tokens;
    ATTO_ASSERT(diag.errorCount() >= 2, "Expected unterminated string and unexpected '@' errors");
}

void testParserHelloAtto() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("hello.atto", R"(
app "HelloAtto"

fn main() -> Void {
    let name: String = "AttoLang"
    print("Welcome to " + name)
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();

    ATTO_ASSERT(!diag.hasErrors(), "HelloAtto should parse without errors");
    ATTO_ASSERT(prog->appDecl.has_value() && prog->appDecl->name == "HelloAtto", "Expected app HelloAtto");
    ATTO_ASSERT(prog->functions.size() == 1, "Expected 1 function");
    ATTO_ASSERT(prog->functions[0].name == "main", "Expected main function");
    ATTO_ASSERT(prog->functions[0].returnType.has_value() && prog->functions[0].returnType->name == "Void", "Expected Void return type");
    ATTO_ASSERT(prog->functions[0].body->statements.size() == 2, "Expected 2 statements in main");
}

void testParserStructsControlFlowAndPrecedence() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("complex.atto", R"(
app "MathDemo"
import std.math

struct Vector2 {
    x: Float = 0.0
    y: Float = 0.0
    fn lengthSq() -> Float {
        return x * x + y * y
    }
}

fn fib(n: Int) -> Int {
    if n <= 1 {
        return n
    } else {
        return fib(n - 1) + fib(n - 2)
    }
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();

    ATTO_ASSERT(!diag.hasErrors(), "Complex sample should parse cleanly");
    ATTO_ASSERT(prog->imports.size() == 1 && prog->imports[0].path == "std.math", "Expected import std.math");
    ATTO_ASSERT(prog->structs.size() == 1 && prog->structs[0].name == "Vector2", "Expected Vector2 struct");
    ATTO_ASSERT(prog->structs[0].fields.size() == 2, "Expected 2 fields on Vector2");
    ATTO_ASSERT(prog->structs[0].methods.size() == 1, "Expected 1 method on Vector2");
    ATTO_ASSERT(prog->functions.size() == 1 && prog->functions[0].name == "fib", "Expected fib function");
}

void testParserSyntaxErrorRecovery() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("err.atto", R"(
fn broken( {
    let x: Int =
}
fn validAfter() -> Int {
    return 42
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();

    ATTO_ASSERT(diag.hasErrors(), "Expected syntax errors for broken function");
    ATTO_ASSERT(!prog->functions.empty(), "Parser should recover and still parse validAfter()");
}

void testExampleFilesOnDisk() {
    atto::SourceManager sm;
    std::string err;
    auto id = sm.loadFile("../examples/hello.atto", err);
    if (!id) {
        id = sm.loadFile("examples/hello.atto", err);
    }
    ATTO_ASSERT(id.has_value(), "Expected examples/hello.atto to exist on disk: " + err);
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(*id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();
    ATTO_ASSERT(!diag.hasErrors(), "examples/hello.atto must parse cleanly");
    ATTO_ASSERT(prog->appDecl.has_value(), "examples/hello.atto must have app declaration");
}

void testLLVMIRHelloAtto() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("hello.atto", R"(
app "HelloAtto"

fn main() -> Void {
    let name: String = "AttoLang"
    print("Welcome to " + name)
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();
    ATTO_ASSERT(!diag.hasErrors(), "Parser must succeed");

    atto::LLVMIRGenerator gen(diag);
    auto irRes = gen.generate(*prog, "hello.atto");
    ATTO_ASSERT(irRes.ok, "LLVM IR generation must succeed without errors");
    ATTO_ASSERT(irRes.llvmIr.find("@.str.0 = private unnamed_addr constant") != std::string::npos, "Expected interned global string literal");
    ATTO_ASSERT(irRes.llvmIr.find("call ptr @atto_rt_str_concat(") != std::string::npos, "Expected string concatenation runtime call");
    ATTO_ASSERT(irRes.llvmIr.find("call void @atto_rt_print_str(") != std::string::npos, "Expected print_str runtime call");
    ATTO_ASSERT(irRes.llvmIr.find("define void @atto_main()") != std::string::npos, "Expected atto_main definition");
    ATTO_ASSERT(irRes.llvmIr.find("define i32 @main()") != std::string::npos, "Expected C ABI main entrypoint");
}

void testLLVMIRFibonacciControlFlow() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("fib.atto", R"(
app "FibonacciBench"

fn fibonacci(n: Int) -> Int {
    if n <= 1 {
        return n
    }
    return fibonacci(n - 1) + fibonacci(n - 2)
}

fn main() -> Void {
    const limit: Int = 10
    let i: Int = 0
    while i < limit {
        print(fibonacci(i))
        i = i + 1
    }
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();
    ATTO_ASSERT(!diag.hasErrors(), "Fibonacci must parse cleanly");

    atto::LLVMIRGenerator gen(diag);
    auto irRes = gen.generate(*prog, "fib.atto");
    ATTO_ASSERT(irRes.ok, "Fibonacci IR generation must succeed");
    ATTO_ASSERT(irRes.llvmIr.find("define i64 @fibonacci(i64 %n.arg)") != std::string::npos, "Expected i64 fibonacci signature");
    ATTO_ASSERT(irRes.llvmIr.find("icmp sle i64") != std::string::npos, "Expected sle comparison in fibonacci");
    ATTO_ASSERT(irRes.llvmIr.find("call i64 @fibonacci(i64") != std::string::npos, "Expected recursive call");
    ATTO_ASSERT(irRes.llvmIr.find("while.cond.") != std::string::npos, "Expected while.cond basic block");
    ATTO_ASSERT(irRes.llvmIr.find("call void @atto_rt_print_int(i64") != std::string::npos, "Expected print_int call");
}

void testLLVMIRStructsAndMethods() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("structs.atto", R"(
app "GeometryModel"

struct Point2D {
    x: Float = 0.0
    y: Float = 0.0

    fn distanceSq(other: Point2D) -> Float {
        let dx: Float = x - other.x
        let dy: Float = y - other.y
        return dx * dx + dy * dy
    }
}

fn main() -> Void {
    let origin: Point2D = Point2D(0.0, 0.0)
    print(origin.x)
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();
    ATTO_ASSERT(!diag.hasErrors(), "Structs example must parse cleanly");

    atto::LLVMIRGenerator gen(diag);
    auto irRes = gen.generate(*prog, "structs.atto");
    ATTO_ASSERT(irRes.ok, "Struct IR generation must succeed");
    ATTO_ASSERT(irRes.llvmIr.find("%struct.Point2D = type { double, double }") != std::string::npos, "Expected LLVM struct type layout");
    ATTO_ASSERT(irRes.llvmIr.find("define double @Point2D__distanceSq(ptr %this, %struct.Point2D %other.arg)") != std::string::npos, "Expected mangled struct method signature");
    ATTO_ASSERT(irRes.llvmIr.find("getelementptr inbounds %struct.Point2D, ptr") != std::string::npos, "Expected GEP struct field access");
    ATTO_ASSERT(irRes.llvmIr.find("fsub double") != std::string::npos, "Expected floating subtraction");
    ATTO_ASSERT(irRes.llvmIr.find("call void @atto_rt_print_float(double") != std::string::npos, "Expected print_float call");
}

void testLLVMIRConstReassignmentDiagnostic() {
    atto::SourceManager sm;
    uint32_t id = sm.addBuffer("const_err.atto", R"(
fn main() -> Void {
    const x: Int = 5
    x = 10
}
)");
    atto::DiagnosticsEngine diag;
    atto::Lexer lexer(id, sm, diag);
    auto tokens = lexer.tokenize();
    atto::Parser parser(tokens, diag);
    auto prog = parser.parseProgram();
    ATTO_ASSERT(!diag.hasErrors(), "Syntax should be valid before codegen");

    atto::LLVMIRGenerator gen(diag);
    auto irRes = gen.generate(*prog, "const_err.atto");
    ATTO_ASSERT(!irRes.ok && diag.hasErrors(), "Reassigning const must emit ATTO-E3001 error");
}

} // namespace

int main() {
    runTest("SourceManager::Locations", testSourceManagerLocations);
    runTest("Lexer::KeywordsLiteralsAndComments", testLexerKeywordsLiteralsAndComments);
    runTest("Lexer::Diagnostics", testLexerDiagnostics);
    runTest("Parser::HelloAtto", testParserHelloAtto);
    runTest("Parser::StructsControlFlowAndPrecedence", testParserStructsControlFlowAndPrecedence);
    runTest("Parser::SyntaxErrorRecovery", testParserSyntaxErrorRecovery);
    runTest("Integration::ExampleFilesOnDisk", testExampleFilesOnDisk);
    runTest("LLVMIR::HelloAtto", testLLVMIRHelloAtto);
    runTest("LLVMIR::FibonacciControlFlow", testLLVMIRFibonacciControlFlow);
    runTest("LLVMIR::StructsAndMethods", testLLVMIRStructsAndMethods);
    runTest("LLVMIR::ConstReassignmentDiagnostic", testLLVMIRConstReassignmentDiagnostic);

    int passed = 0;
    int failed = 0;
    for (const auto& r : g_results) {
        if (r.passed) ++passed;
        else ++failed;
    }
    std::cout << "\nSummary: " << passed << " passed, " << failed << " failed\n";
    return failed == 0 ? 0 : 1;
}
