#include "atto/LLVMIRGenerator.hpp"

#include <iomanip>
#include <sstream>

#ifdef ATTO_HAS_LLVM
#include <llvm/Bitcode/BitcodeWriter.h>
#include <llvm/IR/LLVMContext.h>
#include <llvm/IR/Module.h>
#include <llvm/IR/Verifier.h>
#include <llvm/IRReader/IRReader.h>
#include <llvm/Support/FileSystem.h>
#include <llvm/Support/MemoryBuffer.h>
#include <llvm/Support/SourceMgr.h>
#include <llvm/Support/raw_ostream.h>
#endif

namespace atto {

LLVMIRGenerator::LLVMIRGenerator(DiagnosticsEngine& diag) : diag_(diag) {}

void LLVMIRGenerator::resetState() {
    tempCounter_ = 0;
    labelCounter_ = 0;
    strCounter_ = 0;
    blockTerminated_ = false;
    currentFnReturnLLVM_ = "void";
    currentStructContext_.clear();
    stringConstants_.clear();
    stringPool_.clear();
    structTable_.clear();
    fnReturnTable_.clear();
    scopes_.clear();
    bodyBuffer_.clear();
    emittedFunctions_.clear();
    emittedStructs_.clear();
    usesStrConcat_ = false;
    usesPrintStr_ = false;
    usesPrintInt_ = false;
    usesPrintFloat_ = false;
    usesPrintBool_ = false;
    usesArrayNew_ = false;
}

void LLVMIRGenerator::pushScope() {
    scopes_.emplace_back();
}

void LLVMIRGenerator::popScope() {
    if (!scopes_.empty()) {
        scopes_.pop_back();
    }
}

void LLVMIRGenerator::declareSymbol(const std::string& name, const SymbolEntry& entry) {
    if (scopes_.empty()) {
        pushScope();
    }
    scopes_.back()[name] = entry;
}

const LLVMIRGenerator::SymbolEntry* LLVMIRGenerator::lookupSymbol(const std::string& name) const {
    for (auto it = scopes_.rbegin(); it != scopes_.rend(); ++it) {
        auto found = it->find(name);
        if (found != it->end()) {
            return &found->second;
        }
    }
    return nullptr;
}

std::string LLVMIRGenerator::nextTemp() {
    return "%t" + std::to_string(tempCounter_++);
}

std::string LLVMIRGenerator::nextLabel(const std::string& prefix) {
    return prefix + "." + std::to_string(labelCounter_++);
}

std::string LLVMIRGenerator::escapeLLVMString(const std::string& input, size_t& outByteLen) {
    std::ostringstream oss;
    size_t count = 0;
    for (unsigned char c : input) {
        if (c >= 0x20 && c <= 0x7E && c != '"' && c != '\\') {
            oss << static_cast<char>(c);
        } else {
            oss << '\\' << std::hex << std::uppercase << std::setw(2) << std::setfill('0') << static_cast<int>(c);
        }
        ++count;
    }
    oss << "\\00";
    outByteLen = count + 1;
    return oss.str();
}

std::string LLVMIRGenerator::internString(const std::string& value, size_t& outLen) {
    auto it = stringPool_.find(value);
    if (it != stringPool_.end()) {
        for (const auto& sc : stringConstants_) {
            if (sc.globalName == it->second) {
                outLen = sc.byteLength;
                break;
            }
        }
        return it->second;
    }
    std::string gname = "@.str." + std::to_string(strCounter_++);
    size_t byteLen = 0;
    std::string escaped = escapeLLVMString(value, byteLen);
    stringConstants_.push_back(StringConstant{gname, escaped, byteLen});
    stringPool_[value] = gname;
    outLen = byteLen;
    return gname;
}

std::string LLVMIRGenerator::mapTypeNameToLLVM(const std::string& typeName, bool isArray) const {
    if (isArray) {
        return "ptr";
    }
    if (typeName == "Void" || typeName.empty()) return "void";
    if (typeName == "Int") return "i64";
    if (typeName == "Float") return "double";
    if (typeName == "Bool") return "i1";
    if (typeName == "String") return "ptr";
    if (structTable_.find(typeName) != structTable_.end()) {
        return "%struct." + typeName;
    }
    return "ptr";
}

std::string LLVMIRGenerator::mapTypeToLLVM(const TypeAnnotation& type) const {
    return mapTypeNameToLLVM(type.name, type.isArray);
}

std::string LLVMIRGenerator::defaultValueForLLVMType(const std::string& llvmType) const {
    if (llvmType == "i64") return "0";
    if (llvmType == "double") return "0.0";
    if (llvmType == "i1") return "false";
    if (llvmType == "ptr") return "null";
    return "zeroinitializer";
}

void LLVMIRGenerator::emitLine(const std::string& line) {
    bodyBuffer_ += "  " + line + "\n";
}

void LLVMIRGenerator::emitLabel(const std::string& label) {
    bodyBuffer_ += label + ":\n";
    blockTerminated_ = false;
}

void LLVMIRGenerator::registerStructsAndFunctions(const ProgramNode& program) {
    for (const auto& st : program.structs) {
        std::vector<StructFieldInfo> fields;
        uint32_t idx = 0;
        for (const auto& f : st.fields) {
            fields.push_back(StructFieldInfo{
                f.name,
                mapTypeToLLVM(f.type),
                f.type.name,
                idx++
            });
        }
        structTable_[st.name] = std::move(fields);
        emittedStructs_.push_back(st.name);

        for (const auto& m : st.methods) {
            std::string retAtto = m.returnType ? m.returnType->name : "Void";
            std::string retLLVM = m.returnType ? mapTypeToLLVM(*m.returnType) : "void";
            fnReturnTable_[st.name + "__" + m.name] = {retLLVM, retAtto};
        }
    }

    for (const auto& fn : program.functions) {
        std::string retAtto = fn.returnType ? fn.returnType->name : "Void";
        std::string retLLVM = fn.returnType ? mapTypeToLLVM(*fn.returnType) : "void";
        fnReturnTable_[fn.name] = {retLLVM, retAtto};
    }
}

LLVMIRGenerator::IRValue LLVMIRGenerator::coerceToFloat(const IRValue& val) {
    if (val.llvmType == "double") return val;
    if (val.llvmType == "i64") {
        std::string tmp = nextTemp();
        emitLine(tmp + " = sitofp i64 " + val.reg + " to double");
        return IRValue{tmp, "double", "Float", false, ""};
    }
    return val;
}

LLVMIRGenerator::IRValue LLVMIRGenerator::coerceToBool(const IRValue& val) {
    if (val.llvmType == "i1") return val;
    if (val.llvmType == "i64") {
        std::string tmp = nextTemp();
        emitLine(tmp + " = icmp ne i64 " + val.reg + ", 0");
        return IRValue{tmp, "i1", "Bool", false, ""};
    }
    if (val.llvmType == "double") {
        std::string tmp = nextTemp();
        emitLine(tmp + " = fcmp one double " + val.reg + ", 0.0");
        return IRValue{tmp, "i1", "Bool", false, ""};
    }
    return val;
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitLiteral(const LiteralExpr& expr) {
    switch (expr.literalKind) {
        case LiteralKind::Int:
            return IRValue{expr.value, "i64", "Int", false, ""};
        case LiteralKind::Float: {
            std::string v = expr.value;
            if (v.find('.') == std::string::npos) v += ".0";
            return IRValue{v, "double", "Float", false, ""};
        }
        case LiteralKind::Bool:
            return IRValue{expr.value == "true" ? "true" : "false", "i1", "Bool", false, ""};
        case LiteralKind::String: {
            size_t len = 0;
            std::string gname = internString(expr.value, len);
            std::string tmp = nextTemp();
            emitLine(tmp + " = getelementptr inbounds [" + std::to_string(len) + " x i8], ptr " + gname + ", i64 0, i64 0");
            return IRValue{tmp, "ptr", "String", false, ""};
        }
    }
    return IRValue{"0", "i64", "Int", false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitIdent(const IdentExpr& expr) {
    const SymbolEntry* sym = lookupSymbol(expr.name);
    if (!sym) {
        diag_.warning("ATTO-W3001", "Unresolved identifier '" + expr.name + "' during LLVM IR lowering; emitting zero placeholder", expr.span);
        return IRValue{"0", "i64", "Int", false, ""};
    }

    if (sym->isMemberField) {
        std::string gep = nextTemp();
        std::string structLLVM = "%struct." + currentStructContext_;
        emitLine(gep + " = getelementptr inbounds " + structLLVM + ", ptr %this, i32 0, i32 " + std::to_string(sym->fieldIndex));
        std::string loaded = nextTemp();
        emitLine(loaded + " = load " + sym->llvmType + ", ptr " + gep);
        return IRValue{loaded, sym->llvmType, sym->attoType, false, ""};
    }

    if (sym->llvmType.rfind("%struct.", 0) == 0) {
        // Struct locals are kept by stack pointer for member access / method calls, or loaded when needed
        std::string loaded = nextTemp();
        emitLine(loaded + " = load " + sym->llvmType + ", ptr " + sym->allocaReg);
        return IRValue{loaded, sym->llvmType, sym->attoType, false, sym->attoType};
    }

    std::string loaded = nextTemp();
    emitLine(loaded + " = load " + sym->llvmType + ", ptr " + sym->allocaReg);
    return IRValue{loaded, sym->llvmType, sym->attoType, false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitUnary(const UnaryExpr& expr) {
    if (!expr.operand) return IRValue{"0", "i64", "Int", false, ""};
    IRValue val = emitExpr(*expr.operand);
    if (expr.op == "-") {
        std::string tmp = nextTemp();
        if (val.llvmType == "double") {
            emitLine(tmp + " = fneg double " + val.reg);
            return IRValue{tmp, "double", "Float", false, ""};
        }
        emitLine(tmp + " = sub i64 0, " + val.reg);
        return IRValue{tmp, "i64", "Int", false, ""};
    }
    if (expr.op == "!") {
        IRValue b = coerceToBool(val);
        std::string tmp = nextTemp();
        emitLine(tmp + " = xor i1 " + b.reg + ", true");
        return IRValue{tmp, "i1", "Bool", false, ""};
    }
    return val;
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitBinary(const BinaryExpr& expr) {
    if (!expr.left || !expr.right) return IRValue{"0", "i64", "Int", false, ""};
    IRValue lhs = emitExpr(*expr.left);
    IRValue rhs = emitExpr(*expr.right);

    if (expr.op == "+" && (lhs.attoType == "String" || rhs.attoType == "String")) {
        usesStrConcat_ = true;
        std::string tmp = nextTemp();
        emitLine(tmp + " = call ptr @atto_rt_str_concat(ptr " + lhs.reg + ", ptr " + rhs.reg + ")");
        return IRValue{tmp, "ptr", "String", false, ""};
    }

    if (expr.op == "&&" || expr.op == "||") {
        IRValue lb = coerceToBool(lhs);
        IRValue rb = coerceToBool(rhs);
        std::string tmp = nextTemp();
        std::string opName = (expr.op == "&&") ? "and" : "or";
        emitLine(tmp + " = " + opName + " i1 " + lb.reg + ", " + rb.reg);
        return IRValue{tmp, "i1", "Bool", false, ""};
    }

    bool useFloat = (lhs.llvmType == "double" || rhs.llvmType == "double");
    if (useFloat) {
        lhs = coerceToFloat(lhs);
        rhs = coerceToFloat(rhs);
    }

    if (expr.op == "+" || expr.op == "-" || expr.op == "*" || expr.op == "/" || expr.op == "%") {
        std::string tmp = nextTemp();
        if (useFloat) {
            std::string fop = expr.op == "+" ? "fadd"
                            : expr.op == "-" ? "fsub"
                            : expr.op == "*" ? "fmul"
                                             : "fdiv";
            if (expr.op == "%") fop = "frem";
            emitLine(tmp + " = " + fop + " double " + lhs.reg + ", " + rhs.reg);
            return IRValue{tmp, "double", "Float", false, ""};
        } else {
            std::string iop = expr.op == "+" ? "add"
                            : expr.op == "-" ? "sub"
                            : expr.op == "*" ? "mul"
                            : expr.op == "/" ? "sdiv"
                                             : "srem";
            emitLine(tmp + " = " + iop + " i64 " + lhs.reg + ", " + rhs.reg);
            return IRValue{tmp, "i64", "Int", false, ""};
        }
    }

    if (expr.op == "==" || expr.op == "!=" || expr.op == "<" || expr.op == "<=" || expr.op == ">" || expr.op == ">=") {
        std::string tmp = nextTemp();
        if (useFloat) {
            std::string pred = expr.op == "==" ? "oeq"
                             : expr.op == "!=" ? "one"
                             : expr.op == "<"  ? "olt"
                             : expr.op == "<=" ? "ole"
                             : expr.op == ">"  ? "ogt"
                                               : "oge";
            emitLine(tmp + " = fcmp " + pred + " double " + lhs.reg + ", " + rhs.reg);
        } else {
            std::string pred = expr.op == "==" ? "eq"
                             : expr.op == "!=" ? "ne"
                             : expr.op == "<"  ? "slt"
                             : expr.op == "<=" ? "sle"
                             : expr.op == ">"  ? "sgt"
                                               : "sge";
            std::string cmpType = (lhs.llvmType == "i1" && rhs.llvmType == "i1") ? "i1" : "i64";
            emitLine(tmp + " = icmp " + pred + " " + cmpType + " " + lhs.reg + ", " + rhs.reg);
        }
        return IRValue{tmp, "i1", "Bool", false, ""};
    }

    return lhs;
}

std::string LLVMIRGenerator::resolveLValuePtr(const Expr& target, std::string& outLLVMType, std::string& outAttoType, SourceSpan span) {
    if (const auto* id = dynamic_cast<const IdentExpr*>(&target)) {
        const SymbolEntry* sym = lookupSymbol(id->name);
        if (!sym) {
            diag_.error("ATTO-E3002", "Cannot assign to undeclared variable '" + id->name + "'", span);
            return "";
        }
        if (sym->isConst) {
            diag_.error("ATTO-E3001", "Cannot reassign immutable constant '" + id->name + "'", span);
            return "";
        }
        outLLVMType = sym->llvmType;
        outAttoType = sym->attoType;
        if (sym->isMemberField) {
            std::string gep = nextTemp();
            emitLine(gep + " = getelementptr inbounds %struct." + currentStructContext_ + ", ptr %this, i32 0, i32 " + std::to_string(sym->fieldIndex));
            return gep;
        }
        return sym->allocaReg;
    }

    if (const auto* mem = dynamic_cast<const MemberExpr*>(&target)) {
        if (const auto* objId = dynamic_cast<const IdentExpr*>(mem->object.get())) {
            const SymbolEntry* sym = lookupSymbol(objId->name);
            if (sym) {
                auto stIt = structTable_.find(sym->attoType);
                if (stIt != structTable_.end()) {
                    for (const auto& f : stIt->second) {
                        if (f.name == mem->member) {
                            outLLVMType = f.llvmType;
                            outAttoType = f.attoType;
                            std::string gep = nextTemp();
                            emitLine(gep + " = getelementptr inbounds %struct." + sym->attoType + ", ptr " + sym->allocaReg + ", i32 0, i32 " + std::to_string(f.index));
                            return gep;
                        }
                    }
                }
            }
        }
    }

    diag_.error("ATTO-E3003", "Invalid assignment target", span);
    return "";
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitAssign(const AssignExpr& expr) {
    if (!expr.target || !expr.value) return IRValue{"0", "i64", "Int", false, ""};
    IRValue rhs = emitExpr(*expr.value);
    std::string targetLLVM;
    std::string targetAtto;
    std::string ptr = resolveLValuePtr(*expr.target, targetLLVM, targetAtto, expr.span);
    if (!ptr.empty()) {
        if (targetLLVM == "double" && rhs.llvmType == "i64") {
            rhs = coerceToFloat(rhs);
        }
        emitLine("store " + targetLLVM + " " + rhs.reg + ", ptr " + ptr);
    }
    return rhs;
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitCall(const CallExpr& expr) {
    std::vector<IRValue> argVals;
    argVals.reserve(expr.args.size());
    for (const auto& arg : expr.args) {
        if (arg) {
            argVals.push_back(emitExpr(*arg));
        }
    }

    // Direct identifier calls: print(...), StructConstructor(...), fn(...)
    if (const auto* id = dynamic_cast<const IdentExpr*>(expr.callee.get())) {
        if (id->name == "print") {
            for (const auto& av : argVals) {
                if (av.llvmType == "ptr") {
                    usesPrintStr_ = true;
                    emitLine("call void @atto_rt_print_str(ptr " + av.reg + ")");
                } else if (av.llvmType == "double") {
                    usesPrintFloat_ = true;
                    emitLine("call void @atto_rt_print_float(double " + av.reg + ")");
                } else if (av.llvmType == "i1") {
                    usesPrintBool_ = true;
                    emitLine("call void @atto_rt_print_bool(i1 " + av.reg + ")");
                } else {
                    usesPrintInt_ = true;
                    emitLine("call void @atto_rt_print_int(i64 " + av.reg + ")");
                }
            }
            return IRValue{"", "void", "Void", false, ""};
        }

        // Struct constructor syntax: Point2D(0.0, 0.0)
        auto stIt = structTable_.find(id->name);
        if (stIt != structTable_.end()) {
            std::string structLLVM = "%struct." + id->name;
            std::string objPtr = nextTemp();
            emitLine(objPtr + " = alloca " + structLLVM);
            const auto& fields = stIt->second;
            for (size_t i = 0; i < fields.size() && i < argVals.size(); ++i) {
                IRValue v = argVals[i];
                if (fields[i].llvmType == "double" && v.llvmType == "i64") {
                    v = coerceToFloat(v);
                }
                std::string fptr = nextTemp();
                emitLine(fptr + " = getelementptr inbounds " + structLLVM + ", ptr " + objPtr + ", i32 0, i32 " + std::to_string(fields[i].index));
                emitLine("store " + fields[i].llvmType + " " + v.reg + ", ptr " + fptr);
            }
            std::string loaded = nextTemp();
            emitLine(loaded + " = load " + structLLVM + ", ptr " + objPtr);
            return IRValue{loaded, structLLVM, id->name, false, id->name};
        }

        std::string retLLVM = "i64";
        std::string retAtto = "Int";
        auto fnIt = fnReturnTable_.find(id->name);
        if (fnIt != fnReturnTable_.end()) {
            retLLVM = fnIt->second.first;
            retAtto = fnIt->second.second;
        }

        std::ostringstream callArgs;
        for (size_t i = 0; i < argVals.size(); ++i) {
            if (i > 0) callArgs << ", ";
            callArgs << argVals[i].llvmType << " " << argVals[i].reg;
        }

        if (retLLVM == "void") {
            emitLine("call void @" + id->name + "(" + callArgs.str() + ")");
            return IRValue{"", "void", "Void", false, ""};
        }
        std::string tmp = nextTemp();
        emitLine(tmp + " = call " + retLLVM + " @" + id->name + "(" + callArgs.str() + ")");
        return IRValue{tmp, retLLVM, retAtto, false, ""};
    }

    // Method call: obj.method(args...)
    if (const auto* mem = dynamic_cast<const MemberExpr*>(expr.callee.get())) {
        std::string objPtr;
        std::string structName;
        if (const auto* objId = dynamic_cast<const IdentExpr*>(mem->object.get())) {
            if (const SymbolEntry* sym = lookupSymbol(objId->name)) {
                objPtr = sym->allocaReg;
                structName = sym->attoType;
            }
        }
        if (objPtr.empty() && mem->object) {
            IRValue objVal = emitExpr(*mem->object);
            structName = objVal.attoType;
            objPtr = nextTemp();
            emitLine(objPtr + " = alloca " + objVal.llvmType);
            emitLine("store " + objVal.llvmType + " " + objVal.reg + ", ptr " + objPtr);
        }

        std::string mangled = structName + "__" + mem->member;
        std::string retLLVM = "void";
        std::string retAtto = "Void";
        auto fnIt = fnReturnTable_.find(mangled);
        if (fnIt != fnReturnTable_.end()) {
            retLLVM = fnIt->second.first;
            retAtto = fnIt->second.second;
        }

        std::ostringstream callArgs;
        callArgs << "ptr " << objPtr;
        for (const auto& av : argVals) {
            callArgs << ", " << av.llvmType << " " << av.reg;
        }

        if (retLLVM == "void") {
            emitLine("call void @" + mangled + "(" + callArgs.str() + ")");
            return IRValue{"", "void", "Void", false, ""};
        }
        std::string tmp = nextTemp();
        emitLine(tmp + " = call " + retLLVM + " @" + mangled + "(" + callArgs.str() + ")");
        return IRValue{tmp, retLLVM, retAtto, false, ""};
    }

    return IRValue{"0", "i64", "Int", false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitMember(const MemberExpr& expr) {
    if (!expr.object) return IRValue{"0", "i64", "Int", false, ""};

    std::string objPtr;
    std::string structName;
    if (const auto* objId = dynamic_cast<const IdentExpr*>(expr.object.get())) {
        if (const SymbolEntry* sym = lookupSymbol(objId->name)) {
            objPtr = sym->allocaReg;
            structName = sym->attoType;
        }
    }

    if (objPtr.empty()) {
        IRValue objVal = emitExpr(*expr.object);
        structName = objVal.attoType;
        objPtr = nextTemp();
        emitLine(objPtr + " = alloca " + objVal.llvmType);
        emitLine("store " + objVal.llvmType + " " + objVal.reg + ", ptr " + objPtr);
    }

    auto stIt = structTable_.find(structName);
    if (stIt != structTable_.end()) {
        for (const auto& f : stIt->second) {
            if (f.name == expr.member) {
                std::string fptr = nextTemp();
                emitLine(fptr + " = getelementptr inbounds %struct." + structName + ", ptr " + objPtr + ", i32 0, i32 " + std::to_string(f.index));
                std::string loaded = nextTemp();
                emitLine(loaded + " = load " + f.llvmType + ", ptr " + fptr);
                return IRValue{loaded, f.llvmType, f.attoType, false, ""};
            }
        }
    }

    return IRValue{"0", "i64", "Int", false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitIndex(const IndexExpr& expr) {
    if (expr.object) emitExpr(*expr.object);
    if (expr.index) emitExpr(*expr.index);
    return IRValue{"0", "i64", "Int", false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitArray(const ArrayExpr& expr) {
    usesArrayNew_ = true;
    for (const auto& el : expr.elements) {
        if (el) emitExpr(*el);
    }
    std::string tmp = nextTemp();
    emitLine(tmp + " = call ptr @atto_rt_array_new(i64 " + std::to_string(expr.elements.size()) + ")");
    return IRValue{tmp, "ptr", "Array", false, ""};
}

LLVMIRGenerator::IRValue LLVMIRGenerator::emitExpr(const Expr& expr) {
    if (const auto* lit = dynamic_cast<const LiteralExpr*>(&expr)) return emitLiteral(*lit);
    if (const auto* id = dynamic_cast<const IdentExpr*>(&expr)) return emitIdent(*id);
    if (const auto* un = dynamic_cast<const UnaryExpr*>(&expr)) return emitUnary(*un);
    if (const auto* bin = dynamic_cast<const BinaryExpr*>(&expr)) return emitBinary(*bin);
    if (const auto* asg = dynamic_cast<const AssignExpr*>(&expr)) return emitAssign(*asg);
    if (const auto* call = dynamic_cast<const CallExpr*>(&expr)) return emitCall(*call);
    if (const auto* mem = dynamic_cast<const MemberExpr*>(&expr)) return emitMember(*mem);
    if (const auto* idx = dynamic_cast<const IndexExpr*>(&expr)) return emitIndex(*idx);
    if (const auto* arr = dynamic_cast<const ArrayExpr*>(&expr)) return emitArray(*arr);
    return IRValue{"0", "i64", "Int", false, ""};
}

void LLVMIRGenerator::emitLetStmt(const LetStmt& stmt) {
    IRValue initVal{"0", "i64", "Int", false, ""};
    if (stmt.initializer) {
        initVal = emitExpr(*stmt.initializer);
    }

    std::string attoType = stmt.typeAnnotation ? stmt.typeAnnotation->name : initVal.attoType;
    std::string llvmType = stmt.typeAnnotation ? mapTypeToLLVM(*stmt.typeAnnotation) : initVal.llvmType;
    if (llvmType == "void") {
        llvmType = initVal.llvmType != "void" ? initVal.llvmType : "i64";
    }

    if (llvmType == "double" && initVal.llvmType == "i64") {
        initVal = coerceToFloat(initVal);
    }

    std::string slot = nextTemp();
    emitLine(slot + " = alloca " + llvmType);
    if (stmt.initializer && initVal.llvmType != "void") {
        emitLine("store " + llvmType + " " + initVal.reg + ", ptr " + slot);
    } else {
        emitLine("store " + llvmType + " " + defaultValueForLLVMType(llvmType) + ", ptr " + slot);
    }

    declareSymbol(stmt.name, SymbolEntry{
        slot,
        llvmType,
        attoType,
        stmt.isConst,
        false,
        0
    });
}

void LLVMIRGenerator::emitReturnStmt(const ReturnStmt& stmt) {
    if (stmt.value) {
        IRValue rv = emitExpr(*stmt.value);
        if (currentFnReturnLLVM_ == "double" && rv.llvmType == "i64") {
            rv = coerceToFloat(rv);
        }
        if (currentFnReturnLLVM_ == "void") {
            emitLine("ret void");
        } else {
            emitLine("ret " + currentFnReturnLLVM_ + " " + rv.reg);
        }
    } else {
        if (currentFnReturnLLVM_ == "void") {
            emitLine("ret void");
        } else {
            emitLine("ret " + currentFnReturnLLVM_ + " " + defaultValueForLLVMType(currentFnReturnLLVM_));
        }
    }
    blockTerminated_ = true;
}

void LLVMIRGenerator::emitIfStmt(const IfStmt& stmt) {
    IRValue condVal = stmt.condition ? emitExpr(*stmt.condition) : IRValue{"true", "i1", "Bool", false, ""};
    condVal = coerceToBool(condVal);

    std::string thenLbl = nextLabel("if.then");
    std::string elseLbl = stmt.elseBranch ? nextLabel("if.else") : "";
    std::string endLbl = nextLabel("if.end");

    emitLine("br i1 " + condVal.reg + ", label %" + thenLbl + ", label %" + (stmt.elseBranch ? elseLbl : endLbl));

    emitLabel(thenLbl);
    if (stmt.thenBranch) {
        emitBlock(*stmt.thenBranch);
    }
    bool thenTerminated = blockTerminated_;
    if (!thenTerminated) {
        emitLine("br label %" + endLbl);
    }

    bool elseTerminated = false;
    if (stmt.elseBranch) {
        emitLabel(elseLbl);
        emitStmt(*stmt.elseBranch);
        elseTerminated = blockTerminated_;
        if (!elseTerminated) {
            emitLine("br label %" + endLbl);
        }
    }

    if (!stmt.elseBranch || !thenTerminated || !elseTerminated) {
        emitLabel(endLbl);
    } else {
        blockTerminated_ = true;
    }
}

void LLVMIRGenerator::emitWhileStmt(const WhileStmt& stmt) {
    std::string condLbl = nextLabel("while.cond");
    std::string bodyLbl = nextLabel("while.body");
    std::string endLbl = nextLabel("while.end");

    emitLine("br label %" + condLbl);
    emitLabel(condLbl);

    IRValue condVal = stmt.condition ? emitExpr(*stmt.condition) : IRValue{"false", "i1", "Bool", false, ""};
    condVal = coerceToBool(condVal);
    emitLine("br i1 " + condVal.reg + ", label %" + bodyLbl + ", label %" + endLbl);

    emitLabel(bodyLbl);
    if (stmt.body) {
        emitBlock(*stmt.body);
    }
    if (!blockTerminated_) {
        emitLine("br label %" + condLbl);
    }

    emitLabel(endLbl);
}

void LLVMIRGenerator::emitStmt(const Stmt& stmt) {
    if (blockTerminated_) return;
    if (const auto* ls = dynamic_cast<const LetStmt*>(&stmt)) {
        emitLetStmt(*ls);
    } else if (const auto* rs = dynamic_cast<const ReturnStmt*>(&stmt)) {
        emitReturnStmt(*rs);
    } else if (const auto* is = dynamic_cast<const IfStmt*>(&stmt)) {
        emitIfStmt(*is);
    } else if (const auto* ws = dynamic_cast<const WhileStmt*>(&stmt)) {
        emitWhileStmt(*ws);
    } else if (const auto* bs = dynamic_cast<const BlockStmt*>(&stmt)) {
        emitBlock(*bs);
    } else if (const auto* es = dynamic_cast<const ExprStmt*>(&stmt)) {
        if (es->expression) {
            emitExpr(*es->expression);
        }
    }
}

void LLVMIRGenerator::emitBlock(const BlockStmt& block) {
    pushScope();
    for (const auto& st : block.statements) {
        if (st) {
            emitStmt(*st);
        }
        if (blockTerminated_) break;
    }
    popScope();
}

void LLVMIRGenerator::emitFunction(const FnDecl& fn, const std::string& structOwner) {
    tempCounter_ = 0;
    labelCounter_ = 0;
    blockTerminated_ = false;
    currentStructContext_ = structOwner;

    std::string irName = structOwner.empty() ? fn.name : (structOwner + "__" + fn.name);
    if (structOwner.empty() && fn.name == "main") {
        irName = "atto_main";
    }

    currentFnReturnLLVM_ = fn.returnType ? mapTypeToLLVM(*fn.returnType) : "void";
    emittedFunctions_.push_back(irName);

    std::ostringstream sig;
    sig << "define " << currentFnReturnLLVM_ << " @" << irName << "(";
    bool firstArg = true;
    if (!structOwner.empty()) {
        sig << "ptr %this";
        firstArg = false;
    }
    for (const auto& p : fn.params) {
        if (!firstArg) sig << ", ";
        firstArg = false;
        sig << mapTypeToLLVM(p.type) << " %" << p.name << ".arg";
    }
    sig << ") {\n";
    bodyBuffer_ += sig.str();

    emitLabel("entry");
    pushScope();

    if (!structOwner.empty()) {
        auto stIt = structTable_.find(structOwner);
        if (stIt != structTable_.end()) {
            for (const auto& f : stIt->second) {
                declareSymbol(f.name, SymbolEntry{
                    "%this",
                    f.llvmType,
                    f.attoType,
                    false,
                    true,
                    f.index
                });
            }
        }
    }

    for (const auto& p : fn.params) {
        std::string pLLVM = mapTypeToLLVM(p.type);
        std::string slot = nextTemp();
        emitLine(slot + " = alloca " + pLLVM);
        emitLine("store " + pLLVM + " %" + p.name + ".arg, ptr " + slot);
        declareSymbol(p.name, SymbolEntry{
            slot,
            pLLVM,
            p.type.name,
            false,
            false,
            0
        });
    }

    if (fn.body) {
        for (const auto& st : fn.body->statements) {
            if (st) emitStmt(*st);
            if (blockTerminated_) break;
        }
    }

    if (!blockTerminated_) {
        if (currentFnReturnLLVM_ == "void") {
            emitLine("ret void");
        } else {
            emitLine("ret " + currentFnReturnLLVM_ + " " + defaultValueForLLVMType(currentFnReturnLLVM_));
        }
    }

    popScope();
    bodyBuffer_ += "}\n\n";
    currentStructContext_.clear();
}

LLVMIRModuleResult LLVMIRGenerator::generate(const ProgramNode& program, const std::string& moduleName) {
    resetState();
    registerStructsAndFunctions(program);

    // Emit struct methods and top-level functions into bodyBuffer_
    for (const auto& st : program.structs) {
        for (const auto& method : st.methods) {
            emitFunction(method, st.name);
        }
    }

    bool hasAttoMain = false;
    std::string attoMainRet = "void";
    for (const auto& fn : program.functions) {
        if (fn.name == "main") {
            hasAttoMain = true;
            attoMainRet = fn.returnType ? mapTypeToLLVM(*fn.returnType) : "void";
        }
        emitFunction(fn);
    }

    if (hasAttoMain) {
        bodyBuffer_ += "define i32 @main() {\nentry:\n";
        if (attoMainRet == "void") {
            bodyBuffer_ += "  call void @atto_main()\n  ret i32 0\n}\n\n";
        } else if (attoMainRet == "i64") {
            bodyBuffer_ += "  %rc = call i64 @atto_main()\n  %rc32 = trunc i64 %rc to i32\n  ret i32 %rc32\n}\n\n";
        } else {
            bodyBuffer_ += "  %unused = call " + attoMainRet + " @atto_main()\n  ret i32 0\n}\n\n";
        }
        emittedFunctions_.push_back("main");
    }

    // Assemble complete LLVM module header + structs + globals + runtime externs + functions
    std::ostringstream mod;
    mod << "; ModuleID = '" << moduleName << "'\n";
    if (program.appDecl) {
        mod << "; AttoLang App = \"" << program.appDecl->name << "\"\n";
    }
    mod << "; Generated by AttoLang C++20 LLVMIRGenerator (Opaque Pointers / LLVM 18 IR)\n\n";

    // Struct type declarations
    for (const auto& st : program.structs) {
        mod << "%struct." << st.name << " = type { ";
        const auto& fields = structTable_[st.name];
        for (size_t i = 0; i < fields.size(); ++i) {
            if (i > 0) mod << ", ";
            mod << fields[i].llvmType;
        }
        mod << " }\n";
    }
    if (!program.structs.empty()) {
        mod << "\n";
    }

    // Global string constants
    for (const auto& sc : stringConstants_) {
        mod << sc.globalName << " = private unnamed_addr constant ["
            << sc.byteLength << " x i8] c\"" << sc.rawValue << "\", align 1\n";
    }
    if (!stringConstants_.empty()) {
        mod << "\n";
    }

    // Runtime ABI declarations
    if (usesStrConcat_) mod << "declare ptr @atto_rt_str_concat(ptr, ptr)\n";
    if (usesPrintStr_) mod << "declare void @atto_rt_print_str(ptr)\n";
    if (usesPrintInt_) mod << "declare void @atto_rt_print_int(i64)\n";
    if (usesPrintFloat_) mod << "declare void @atto_rt_print_float(double)\n";
    if (usesPrintBool_) mod << "declare void @atto_rt_print_bool(i1)\n";
    if (usesArrayNew_) mod << "declare ptr @atto_rt_array_new(i64)\n";
    if (usesStrConcat_ || usesPrintStr_ || usesPrintInt_ || usesPrintFloat_ || usesPrintBool_ || usesArrayNew_) {
        mod << "\n";
    }

    mod << bodyBuffer_;

    LLVMIRModuleResult result;
    result.ok = !diag_.hasErrors();
#ifdef ATTO_HAS_LLVM
    result.bitcodeSupported = true;
#else
    result.bitcodeSupported = false;
#endif
    result.moduleName = moduleName;
    result.llvmIr = mod.str();
    result.emittedFunctions = std::move(emittedFunctions_);
    result.emittedStructs = std::move(emittedStructs_);
    return result;
}

#ifdef ATTO_HAS_LLVM
bool LLVMIRGenerator::writeBitcodeToFile(const ProgramNode& program,
                                         const std::string& outputPath,
                                         std::string& errorOut) {
    LLVMIRModuleResult res = generate(program, outputPath);
    if (!res.ok) {
        errorOut = "Codegen failed due to diagnostics.";
        return false;
    }
    llvm::LLVMContext ctx;
    llvm::SMDiagnostic err;
    auto memBuf = llvm::MemoryBuffer::getMemBuffer(res.llvmIr, "atto.ll");
    std::unique_ptr<llvm::Module> mod = llvm::parseIR(memBuf->getMemBufferRef(), err, ctx);
    if (!mod) {
        errorOut = "LLVM IR parse error: " + err.getMessage().str();
        return false;
    }
    std::string verifyErr;
    llvm::raw_string_ostream verifyStream(verifyErr);
    if (llvm::verifyModule(*mod, &verifyStream)) {
        errorOut = "LLVM module verification failed: " + verifyErr;
        return false;
    }
    std::error_code ec;
    llvm::raw_fd_ostream out(outputPath, ec, llvm::sys::fs::OF_None);
    if (ec) {
        errorOut = "Cannot open bitcode output path: " + ec.message();
        return false;
    }
    llvm::WriteBitcodeToFile(*mod, out);
    out.flush();
    return true;
}
#endif

} // namespace atto
