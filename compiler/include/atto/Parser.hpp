#pragma once

#include "atto/Ast.hpp"
#include "atto/Diagnostics.hpp"
#include "atto/Token.hpp"
#include <memory>
#include <vector>

namespace atto {

class Parser {
public:
    Parser(std::vector<Token> tokens, DiagnosticsEngine& diag);

    std::unique_ptr<ProgramNode> parseProgram();

private:
    std::vector<Token> tokens_;
    DiagnosticsEngine& diag_;
    size_t current_ = 0;

    const Token& peek(size_t offset = 0) const;
    const Token& previous() const;
    bool isAtEnd() const;
    bool check(TokenKind kind) const;
    const Token& advance();
    bool match(TokenKind kind);
    const Token& consume(TokenKind kind, std::string code, std::string message);
    void synchronize();

    std::optional<AppDecl> parseAppDecl();
    std::optional<ImportDecl> parseImportDecl();
    std::optional<TypeAnnotation> parseTypeAnnotation();
    std::optional<FnDecl> parseFnDecl();
    std::optional<StructDecl> parseStructDecl();
    std::unique_ptr<BlockStmt> parseBlock();
    std::unique_ptr<Stmt> parseStmt();
    std::unique_ptr<LetStmt> parseLetOrConstStmt(bool isConst);
    std::unique_ptr<ReturnStmt> parseReturnStmt();
    std::unique_ptr<IfStmt> parseIfStmt();
    std::unique_ptr<WhileStmt> parseWhileStmt();

    std::unique_ptr<Expr> parseExpr();
    std::unique_ptr<Expr> parseAssignment();
    std::unique_ptr<Expr> parseLogicOr();
    std::unique_ptr<Expr> parseLogicAnd();
    std::unique_ptr<Expr> parseEquality();
    std::unique_ptr<Expr> parseComparison();
    std::unique_ptr<Expr> parseTerm();
    std::unique_ptr<Expr> parseFactor();
    std::unique_ptr<Expr> parseUnary();
    std::unique_ptr<Expr> parsePostfix();
    std::unique_ptr<Expr> parsePrimary();
};

} // namespace atto
