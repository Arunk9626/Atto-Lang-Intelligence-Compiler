#pragma once

#include "atto/Ast.hpp"
#include "atto/Diagnostics.hpp"
#include <string>
#include <unordered_map>
#include <vector>

namespace atto {

struct LLVMIRModuleResult {
    bool ok = false;
    bool bitcodeSupported = false;
    std::string moduleName;
    std::string llvmIr;
    std::vector<std::string> emittedFunctions;
    std::vector<std::string> emittedStructs;
};

class LLVMIRGenerator {
public:
    explicit LLVMIRGenerator(DiagnosticsEngine& diag);

    LLVMIRModuleResult generate(const ProgramNode& program, const std::string& moduleName = "atto_module");

#ifdef ATTO_HAS_LLVM
    // Emits verified LLVM binary bitcode (.bc) when compiled with -DATTO_ENABLE_LLVM=ON
    bool writeBitcodeToFile(const ProgramNode& program,
                            const std::string& outputPath,
                            std::string& errorOut);
#endif

private:
    struct IRValue {
        std::string reg;
        std::string llvmType;
        std::string attoType;
        bool isLValuePtr = false;
        std::string targetStruct;
    };

    struct SymbolEntry {
        std::string allocaReg;
        std::string llvmType;
        std::string attoType;
        bool isConst = false;
        bool isMemberField = false;
        uint32_t fieldIndex = 0;
    };

    struct StructFieldInfo {
        std::string name;
        std::string llvmType;
        std::string attoType;
        uint32_t index = 0;
    };

    struct StringConstant {
        std::string globalName;
        std::string rawValue;
        size_t byteLength = 0;
    };

    DiagnosticsEngine& diag_;

    uint32_t tempCounter_ = 0;
    uint32_t labelCounter_ = 0;
    uint32_t strCounter_ = 0;
    bool blockTerminated_ = false;
    std::string currentFnReturnLLVM_ = "void";
    std::string currentStructContext_;

    std::vector<StringConstant> stringConstants_;
    std::unordered_map<std::string, std::string> stringPool_;
    std::unordered_map<std::string, std::vector<StructFieldInfo>> structTable_;
    std::unordered_map<std::string, std::pair<std::string, std::string>> fnReturnTable_;
    std::vector<std::unordered_map<std::string, SymbolEntry>> scopes_;

    std::string bodyBuffer_;
    std::vector<std::string> emittedFunctions_;
    std::vector<std::string> emittedStructs_;

    // Runtime declaration flags so only referenced runtime helpers are declared
    bool usesStrConcat_ = false;
    bool usesPrintStr_ = false;
    bool usesPrintInt_ = false;
    bool usesPrintFloat_ = false;
    bool usesPrintBool_ = false;
    bool usesArrayNew_ = false;

    void resetState();
    void pushScope();
    void popScope();
    void declareSymbol(const std::string& name, const SymbolEntry& entry);
    const SymbolEntry* lookupSymbol(const std::string& name) const;

    std::string nextTemp();
    std::string nextLabel(const std::string& prefix);
    std::string internString(const std::string& value, size_t& outLen);

    std::string mapTypeToLLVM(const TypeAnnotation& type) const;
    std::string mapTypeNameToLLVM(const std::string& typeName, bool isArray = false) const;
    std::string defaultValueForLLVMType(const std::string& llvmType) const;
    static std::string escapeLLVMString(const std::string& input, size_t& outByteLen);

    void emitLine(const std::string& line);
    void emitLabel(const std::string& label);

    void registerStructsAndFunctions(const ProgramNode& program);
    void emitFunction(const FnDecl& fn, const std::string& structOwner = "");
    void emitBlock(const BlockStmt& block);
    void emitStmt(const Stmt& stmt);
    void emitLetStmt(const LetStmt& stmt);
    void emitReturnStmt(const ReturnStmt& stmt);
    void emitIfStmt(const IfStmt& stmt);
    void emitWhileStmt(const WhileStmt& stmt);

    IRValue emitExpr(const Expr& expr);
    IRValue emitLiteral(const LiteralExpr& expr);
    IRValue emitIdent(const IdentExpr& expr);
    IRValue emitUnary(const UnaryExpr& expr);
    IRValue emitBinary(const BinaryExpr& expr);
    IRValue emitAssign(const AssignExpr& expr);
    IRValue emitCall(const CallExpr& expr);
    IRValue emitMember(const MemberExpr& expr);
    IRValue emitIndex(const IndexExpr& expr);
    IRValue emitArray(const ArrayExpr& expr);

    IRValue coerceToFloat(const IRValue& val);
    IRValue coerceToBool(const IRValue& val);
    std::string resolveLValuePtr(const Expr& target, std::string& outLLVMType, std::string& outAttoType, SourceSpan span);
};

} // namespace atto
