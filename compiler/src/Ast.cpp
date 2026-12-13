#include "atto/Ast.hpp"
#include "atto/Diagnostics.hpp"
#include <sstream>

namespace atto {

std::string spanToJson(const SourceSpan& span) {
    std::ostringstream oss;
    oss << "{\"line\":" << span.start.line
        << ",\"column\":" << span.start.column
        << ",\"endLine\":" << span.end.line
        << ",\"endColumn\":" << span.end.column << "}";
    return oss.str();
}

std::string typeAnnotationToJson(const TypeAnnotation& type) {
    std::ostringstream oss;
    oss << "{\"name\":\"" << jsonEscape(type.name) << "\","
        << "\"isArray\":" << (type.isArray ? "true" : "false") << ","
        << "\"genericArgs\":[";
    for (size_t i = 0; i < type.genericArgs.size(); ++i) {
        if (i > 0) oss << ",";
        oss << typeAnnotationToJson(type.genericArgs[i]);
    }
    oss << "]}";
    return oss.str();
}

std::string LiteralExpr::toJson() const {
    const char* lkind = "Int";
    switch (literalKind) {
        case LiteralKind::Int: lkind = "Int"; break;
        case LiteralKind::Float: lkind = "Float"; break;
        case LiteralKind::Bool: lkind = "Bool"; break;
        case LiteralKind::String: lkind = "String"; break;
    }
    std::ostringstream oss;
    oss << "{\"kind\":\"LiteralExpr\",\"literalKind\":\"" << lkind << "\","
        << "\"value\":\"" << jsonEscape(value) << "\","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string IdentExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"IdentExpr\",\"name\":\"" << jsonEscape(name) << "\","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string UnaryExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"UnaryExpr\",\"op\":\"" << jsonEscape(op) << "\","
        << "\"operand\":" << (operand ? operand->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string BinaryExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"BinaryExpr\",\"op\":\"" << jsonEscape(op) << "\","
        << "\"left\":" << (left ? left->toJson() : "null") << ","
        << "\"right\":" << (right ? right->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string AssignExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"AssignExpr\","
        << "\"target\":" << (target ? target->toJson() : "null") << ","
        << "\"value\":" << (value ? value->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string CallExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"CallExpr\","
        << "\"callee\":" << (callee ? callee->toJson() : "null") << ","
        << "\"args\":[";
    for (size_t i = 0; i < args.size(); ++i) {
        if (i > 0) oss << ",";
        oss << (args[i] ? args[i]->toJson() : "null");
    }
    oss << "],\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string MemberExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"MemberExpr\","
        << "\"object\":" << (object ? object->toJson() : "null") << ","
        << "\"member\":\"" << jsonEscape(member) << "\","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string IndexExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"IndexExpr\","
        << "\"object\":" << (object ? object->toJson() : "null") << ","
        << "\"index\":" << (index ? index->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string ArrayExpr::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"ArrayExpr\",\"elements\":[";
    for (size_t i = 0; i < elements.size(); ++i) {
        if (i > 0) oss << ",";
        oss << (elements[i] ? elements[i]->toJson() : "null");
    }
    oss << "],\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string BlockStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"BlockStmt\",\"statements\":[";
    for (size_t i = 0; i < statements.size(); ++i) {
        if (i > 0) oss << ",";
        oss << (statements[i] ? statements[i]->toJson() : "null");
    }
    oss << "],\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string LetStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"" << kindName() << "\","
        << "\"isConst\":" << (isConst ? "true" : "false") << ","
        << "\"name\":\"" << jsonEscape(name) << "\","
        << "\"type\":" << (typeAnnotation ? typeAnnotationToJson(*typeAnnotation) : "null") << ","
        << "\"initializer\":" << (initializer ? initializer->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string ReturnStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"ReturnStmt\","
        << "\"value\":" << (value ? value->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string IfStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"IfStmt\","
        << "\"condition\":" << (condition ? condition->toJson() : "null") << ","
        << "\"thenBranch\":" << (thenBranch ? thenBranch->toJson() : "null") << ","
        << "\"elseBranch\":" << (elseBranch ? elseBranch->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string WhileStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"WhileStmt\","
        << "\"condition\":" << (condition ? condition->toJson() : "null") << ","
        << "\"body\":" << (body ? body->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string ExprStmt::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"ExprStmt\","
        << "\"expression\":" << (expression ? expression->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string FnDecl::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"FnDecl\","
        << "\"isAsync\":" << (isAsync ? "true" : "false") << ","
        << "\"name\":\"" << jsonEscape(name) << "\","
        << "\"params\":[";
    for (size_t i = 0; i < params.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "{\"name\":\"" << jsonEscape(params[i].name) << "\","
            << "\"type\":" << typeAnnotationToJson(params[i].type) << "}";
    }
    oss << "],\"returnType\":" << (returnType ? typeAnnotationToJson(*returnType) : "null") << ","
        << "\"body\":" << (body ? body->toJson() : "null") << ","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string StructDecl::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"" << (isClass ? "ClassDecl" : "StructDecl") << "\","
        << "\"name\":\"" << jsonEscape(name) << "\","
        << "\"fields\":[";
    for (size_t i = 0; i < fields.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "{\"name\":\"" << jsonEscape(fields[i].name) << "\","
            << "\"type\":" << typeAnnotationToJson(fields[i].type) << ","
            << "\"defaultValue\":" << (fields[i].defaultValue ? fields[i].defaultValue->toJson() : "null") << "}";
    }
    oss << "],\"methods\":[";
    for (size_t i = 0; i < methods.size(); ++i) {
        if (i > 0) oss << ",";
        oss << methods[i].toJson();
    }
    oss << "],\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string ImportDecl::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"ImportDecl\",\"path\":\"" << jsonEscape(path) << "\","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string AppDecl::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"AppDecl\",\"name\":\"" << jsonEscape(name) << "\","
        << "\"span\":" << spanToJson(span) << "}";
    return oss.str();
}

std::string ProgramNode::toJson() const {
    std::ostringstream oss;
    oss << "{\"kind\":\"Program\","
        << "\"app\":" << (appDecl ? appDecl->toJson() : "null") << ","
        << "\"imports\":[";
    for (size_t i = 0; i < imports.size(); ++i) {
        if (i > 0) oss << ",";
        oss << imports[i].toJson();
    }
    oss << "],\"structs\":[";
    for (size_t i = 0; i < structs.size(); ++i) {
        if (i > 0) oss << ",";
        oss << structs[i].toJson();
    }
    oss << "],\"globals\":[";
    for (size_t i = 0; i < globals.size(); ++i) {
        if (i > 0) oss << ",";
        oss << (globals[i] ? globals[i]->toJson() : "null");
    }
    oss << "],\"functions\":[";
    for (size_t i = 0; i < functions.size(); ++i) {
        if (i > 0) oss << ",";
        oss << functions[i].toJson();
    }
    oss << "]}";
    return oss.str();
}

} // namespace atto
