#pragma once

#include "atto/SourceManager.hpp"
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace atto {

struct TypeAnnotation {
    std::string name;
    bool isArray = false;
    std::vector<TypeAnnotation> genericArgs;
    SourceSpan span;
};

struct Expr {
    SourceSpan span;
    virtual ~Expr() = default;
    virtual std::string kindName() const = 0;
    virtual std::string toJson() const = 0;
};

struct Stmt {
    SourceSpan span;
    virtual ~Stmt() = default;
    virtual std::string kindName() const = 0;
    virtual std::string toJson() const = 0;
};

enum class LiteralKind {
    Int,
    Float,
    Bool,
    String
};

struct LiteralExpr : Expr {
    LiteralKind literalKind;
    std::string value;
    std::string kindName() const override { return "LiteralExpr"; }
    std::string toJson() const override;
};

struct IdentExpr : Expr {
    std::string name;
    std::string kindName() const override { return "IdentExpr"; }
    std::string toJson() const override;
};

struct UnaryExpr : Expr {
    std::string op;
    std::unique_ptr<Expr> operand;
    std::string kindName() const override { return "UnaryExpr"; }
    std::string toJson() const override;
};

struct BinaryExpr : Expr {
    std::string op;
    std::unique_ptr<Expr> left;
    std::unique_ptr<Expr> right;
    std::string kindName() const override { return "BinaryExpr"; }
    std::string toJson() const override;
};

struct AssignExpr : Expr {
    std::unique_ptr<Expr> target;
    std::unique_ptr<Expr> value;
    std::string kindName() const override { return "AssignExpr"; }
    std::string toJson() const override;
};

struct CallExpr : Expr {
    std::unique_ptr<Expr> callee;
    std::vector<std::unique_ptr<Expr>> args;
    std::string kindName() const override { return "CallExpr"; }
    std::string toJson() const override;
};

struct MemberExpr : Expr {
    std::unique_ptr<Expr> object;
    std::string member;
    std::string kindName() const override { return "MemberExpr"; }
    std::string toJson() const override;
};

struct IndexExpr : Expr {
    std::unique_ptr<Expr> object;
    std::unique_ptr<Expr> index;
    std::string kindName() const override { return "IndexExpr"; }
    std::string toJson() const override;
};

struct ArrayExpr : Expr {
    std::vector<std::unique_ptr<Expr>> elements;
    std::string kindName() const override { return "ArrayExpr"; }
    std::string toJson() const override;
};

struct BlockStmt : Stmt {
    std::vector<std::unique_ptr<Stmt>> statements;
    std::string kindName() const override { return "BlockStmt"; }
    std::string toJson() const override;
};

struct LetStmt : Stmt {
    bool isConst = false;
    std::string name;
    std::optional<TypeAnnotation> typeAnnotation;
    std::unique_ptr<Expr> initializer;
    std::string kindName() const override { return isConst ? "ConstStmt" : "LetStmt"; }
    std::string toJson() const override;
};

struct ReturnStmt : Stmt {
    std::unique_ptr<Expr> value;
    std::string kindName() const override { return "ReturnStmt"; }
    std::string toJson() const override;
};

struct IfStmt : Stmt {
    std::unique_ptr<Expr> condition;
    std::unique_ptr<BlockStmt> thenBranch;
    std::unique_ptr<Stmt> elseBranch; // BlockStmt or IfStmt
    std::string kindName() const override { return "IfStmt"; }
    std::string toJson() const override;
};

struct WhileStmt : Stmt {
    std::unique_ptr<Expr> condition;
    std::unique_ptr<BlockStmt> body;
    std::string kindName() const override { return "WhileStmt"; }
    std::string toJson() const override;
};

struct ExprStmt : Stmt {
    std::unique_ptr<Expr> expression;
    std::string kindName() const override { return "ExprStmt"; }
    std::string toJson() const override;
};

struct ParamDecl {
    std::string name;
    TypeAnnotation type;
    SourceSpan span;
};

struct FnDecl {
    bool isAsync = false;
    std::string name;
    std::vector<ParamDecl> params;
    std::optional<TypeAnnotation> returnType;
    std::unique_ptr<BlockStmt> body;
    SourceSpan span;
    std::string toJson() const;
};

struct FieldDecl {
    std::string name;
    TypeAnnotation type;
    std::unique_ptr<Expr> defaultValue;
    SourceSpan span;
};

struct StructDecl {
    bool isClass = false;
    std::string name;
    std::vector<FieldDecl> fields;
    std::vector<FnDecl> methods;
    SourceSpan span;
    std::string toJson() const;
};

struct ImportDecl {
    std::string path;
    SourceSpan span;
    std::string toJson() const;
};

struct AppDecl {
    std::string name;
    SourceSpan span;
    std::string toJson() const;
};

struct ProgramNode {
    std::optional<AppDecl> appDecl;
    std::vector<ImportDecl> imports;
    std::vector<StructDecl> structs;
    std::vector<FnDecl> functions;
    std::vector<std::unique_ptr<LetStmt>> globals;
    std::string toJson() const;
};

std::string typeAnnotationToJson(const TypeAnnotation& type);
std::string spanToJson(const SourceSpan& span);

} // namespace atto
