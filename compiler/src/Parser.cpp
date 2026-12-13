#include "atto/Parser.hpp"

namespace atto {

Parser::Parser(std::vector<Token> tokens, DiagnosticsEngine& diag)
    : tokens_(std::move(tokens)), diag_(diag) {
    if (tokens_.empty() || tokens_.back().kind != TokenKind::Eof) {
        tokens_.push_back(Token{TokenKind::Eof, "", "", SourceSpan{}});
    }
}

const Token& Parser::peek(size_t offset) const {
    size_t idx = current_ + offset;
    if (idx >= tokens_.size()) {
        return tokens_.back();
    }
    return tokens_[idx];
}

const Token& Parser::previous() const {
    if (current_ == 0) {
        return tokens_.front();
    }
    return tokens_[current_ - 1];
}

bool Parser::isAtEnd() const {
    return peek().kind == TokenKind::Eof;
}

bool Parser::check(TokenKind kind) const {
    return peek().kind == kind;
}

const Token& Parser::advance() {
    if (!isAtEnd()) {
        ++current_;
    }
    return previous();
}

bool Parser::match(TokenKind kind) {
    if (!check(kind)) {
        return false;
    }
    advance();
    return true;
}

const Token& Parser::consume(TokenKind kind, std::string code, std::string message) {
    if (check(kind)) {
        return advance();
    }
    diag_.error(std::move(code), std::move(message), peek().span);
    return peek();
}

void Parser::synchronize() {
    advance();
    while (!isAtEnd()) {
        if (previous().kind == TokenKind::RBrace || previous().kind == TokenKind::Semicolon) {
            return;
        }
        switch (peek().kind) {
            case TokenKind::KwFn:
            case TokenKind::KwAsync:
            case TokenKind::KwStruct:
            case TokenKind::KwClass:
            case TokenKind::KwLet:
            case TokenKind::KwConst:
            case TokenKind::KwReturn:
            case TokenKind::KwIf:
            case TokenKind::KwWhile:
            case TokenKind::KwImport:
                return;
            default:
                advance();
        }
    }
}

static bool isTypeToken(TokenKind kind) {
    return kind == TokenKind::Identifier ||
           kind == TokenKind::KwVoid ||
           kind == TokenKind::KwInt ||
           kind == TokenKind::KwFloat ||
           kind == TokenKind::KwBool ||
           kind == TokenKind::KwString;
}

std::optional<TypeAnnotation> Parser::parseTypeAnnotation() {
    if (match(TokenKind::LBracket)) {
        SourceSpan startSpan = previous().span;
        auto elem = parseTypeAnnotation();
        if (!elem) {
            return std::nullopt;
        }
        const Token& rbracket = consume(TokenKind::RBracket, "ATTO-E2010", "Expected ']' after array element type");
        TypeAnnotation arr;
        arr.name = elem->name;
        arr.isArray = true;
        arr.genericArgs = std::move(elem->genericArgs);
        arr.span = SourceSpan{startSpan.fileId, startSpan.start, rbracket.span.end};
        return arr;
    }

    if (!isTypeToken(peek().kind)) {
        diag_.error("ATTO-E2009", "Expected type name", peek().span);
        return std::nullopt;
    }

    const Token& typeTok = advance();
    TypeAnnotation t;
    t.name = typeTok.lexeme;
    t.span = typeTok.span;

    if (match(TokenKind::Less)) {
        do {
            auto arg = parseTypeAnnotation();
            if (arg) {
                t.genericArgs.push_back(std::move(*arg));
            }
        } while (match(TokenKind::Comma));
        const Token& gt = consume(TokenKind::Greater, "ATTO-E2011", "Expected '>' closing generic type arguments");
        t.span.end = gt.span.end;
    }

    return t;
}

std::optional<AppDecl> Parser::parseAppDecl() {
    const Token& kw = advance(); // 'app'
    if (!check(TokenKind::StringLiteral)) {
        diag_.error("ATTO-E2001", "Expected application name string literal after 'app'", peek().span);
        return std::nullopt;
    }
    const Token& nameTok = advance();
    AppDecl decl;
    decl.name = nameTok.literalValue;
    decl.span = SourceSpan{kw.span.fileId, kw.span.start, nameTok.span.end};
    return decl;
}

std::optional<ImportDecl> Parser::parseImportDecl() {
    const Token& kw = advance(); // 'import'
    std::string path;
    SourceSpan endSpan = kw.span;
    if (check(TokenKind::StringLiteral)) {
        const Token& strTok = advance();
        path = strTok.literalValue;
        endSpan = strTok.span;
    } else if (check(TokenKind::Identifier)) {
        const Token& first = advance();
        path = first.lexeme;
        endSpan = first.span;
        while (match(TokenKind::Dot)) {
            const Token& seg = consume(TokenKind::Identifier, "ATTO-E2002", "Expected module identifier after '.' in import");
            path += "." + seg.lexeme;
            endSpan = seg.span;
        }
    } else {
        diag_.error("ATTO-E2002", "Expected module name or string path after 'import'", peek().span);
        return std::nullopt;
    }
    return ImportDecl{path, SourceSpan{kw.span.fileId, kw.span.start, endSpan.end}};
}

std::optional<FnDecl> Parser::parseFnDecl() {
    SourceSpan startSpan = peek().span;
    bool isAsync = match(TokenKind::KwAsync);
    consume(TokenKind::KwFn, "ATTO-E2003", "Expected 'fn' keyword");
    if (!check(TokenKind::Identifier)) {
        diag_.error("ATTO-E2004", "Expected function name identifier", peek().span);
        synchronize();
        return std::nullopt;
    }
    const Token& nameTok = advance();

    FnDecl fn;
    fn.isAsync = isAsync;
    fn.name = nameTok.lexeme;

    consume(TokenKind::LParen, "ATTO-E2005", "Expected '(' after function name");
    if (!check(TokenKind::RParen)) {
        do {
            if (!check(TokenKind::Identifier)) {
                diag_.error("ATTO-E2006", "Expected parameter name", peek().span);
                break;
            }
            const Token& pName = advance();
            consume(TokenKind::Colon, "ATTO-E2007", "Expected ':' after parameter name");
            auto pType = parseTypeAnnotation();
            if (pType) {
                ParamDecl param;
                param.name = pName.lexeme;
                param.type = std::move(*pType);
                param.span = SourceSpan{pName.span.fileId, pName.span.start, param.type.span.end};
                fn.params.push_back(std::move(param));
            }
        } while (match(TokenKind::Comma));
    }
    consume(TokenKind::RParen, "ATTO-E2008", "Expected ')' after parameter list");

    if (match(TokenKind::Arrow)) {
        fn.returnType = parseTypeAnnotation();
    }

    fn.body = parseBlock();
    fn.span = SourceSpan{startSpan.fileId, startSpan.start, previous().span.end};
    return fn;
}

std::optional<StructDecl> Parser::parseStructDecl() {
    const Token& kw = advance(); // 'struct' or 'class'
    bool isClass = (kw.kind == TokenKind::KwClass);
    if (!check(TokenKind::Identifier)) {
        diag_.error("ATTO-E2012", "Expected struct/class name identifier", peek().span);
        synchronize();
        return std::nullopt;
    }
    const Token& nameTok = advance();
    StructDecl decl;
    decl.isClass = isClass;
    decl.name = nameTok.lexeme;

    consume(TokenKind::LBrace, "ATTO-E2013", "Expected '{' opening struct/class body");
    while (!check(TokenKind::RBrace) && !isAtEnd()) {
        if (check(TokenKind::KwFn) || check(TokenKind::KwAsync)) {
            auto method = parseFnDecl();
            if (method) {
                decl.methods.push_back(std::move(*method));
            }
        } else if (check(TokenKind::Identifier)) {
            const Token& fName = advance();
            consume(TokenKind::Colon, "ATTO-E2014", "Expected ':' after field name");
            auto fType = parseTypeAnnotation();
            std::unique_ptr<Expr> defVal;
            if (match(TokenKind::Equal)) {
                defVal = parseExpr();
            }
            match(TokenKind::Semicolon);
            if (fType) {
                FieldDecl field;
                field.name = fName.lexeme;
                field.type = std::move(*fType);
                field.defaultValue = std::move(defVal);
                field.span = SourceSpan{fName.span.fileId, fName.span.start, previous().span.end};
                decl.fields.push_back(std::move(field));
            }
        } else {
            diag_.error("ATTO-E2015", "Unexpected token inside struct/class body", peek().span);
            advance();
        }
    }
    const Token& rbrace = consume(TokenKind::RBrace, "ATTO-E2016", "Expected '}' closing struct/class body");
    decl.span = SourceSpan{kw.span.fileId, kw.span.start, rbrace.span.end};
    return decl;
}

std::unique_ptr<BlockStmt> Parser::parseBlock() {
    auto block = std::make_unique<BlockStmt>();
    const Token& lbrace = consume(TokenKind::LBrace, "ATTO-E2020", "Expected '{' to begin block");
    if (lbrace.kind != TokenKind::LBrace) {
        return block;
    }
    while (!check(TokenKind::RBrace) && !isAtEnd()) {
        size_t before = current_;
        auto stmt = parseStmt();
        if (stmt) {
            block->statements.push_back(std::move(stmt));
        }
        if (current_ == before) {
            synchronize();
        }
    }
    const Token& rbrace = consume(TokenKind::RBrace, "ATTO-E2021", "Expected '}' to close block");
    block->span = SourceSpan{lbrace.span.fileId, lbrace.span.start, rbrace.span.end};
    return block;
}

std::unique_ptr<Stmt> Parser::parseStmt() {
    if (match(TokenKind::KwLet)) {
        return parseLetOrConstStmt(false);
    }
    if (match(TokenKind::KwConst)) {
        return parseLetOrConstStmt(true);
    }
    if (match(TokenKind::KwReturn)) {
        return parseReturnStmt();
    }
    if (match(TokenKind::KwIf)) {
        return parseIfStmt();
    }
    if (match(TokenKind::KwWhile)) {
        return parseWhileStmt();
    }
    if (check(TokenKind::LBrace)) {
        return parseBlock();
    }

    auto expr = parseExpr();
    match(TokenKind::Semicolon);
    if (!expr) {
        return nullptr;
    }
    auto stmt = std::make_unique<ExprStmt>();
    stmt->span = expr->span;
    stmt->expression = std::move(expr);
    return stmt;
}

std::unique_ptr<LetStmt> Parser::parseLetOrConstStmt(bool isConst) {
    const Token& kw = previous();
    if (!check(TokenKind::Identifier)) {
        diag_.error("ATTO-E2022", "Expected variable name after declaration keyword", peek().span);
        synchronize();
        return nullptr;
    }
    const Token& nameTok = advance();
    auto stmt = std::make_unique<LetStmt>();
    stmt->isConst = isConst;
    stmt->name = nameTok.lexeme;

    if (match(TokenKind::Colon)) {
        stmt->typeAnnotation = parseTypeAnnotation();
    }

    if (match(TokenKind::Equal)) {
        stmt->initializer = parseExpr();
    } else {
        diag_.error("ATTO-E2023", "Variable declaration requires an '=' initializer", peek().span);
    }
    match(TokenKind::Semicolon);
    stmt->span = SourceSpan{kw.span.fileId, kw.span.start, previous().span.end};
    return stmt;
}

std::unique_ptr<ReturnStmt> Parser::parseReturnStmt() {
    const Token& kw = previous();
    auto stmt = std::make_unique<ReturnStmt>();
    if (!check(TokenKind::RBrace) && !check(TokenKind::Semicolon) && !isAtEnd()) {
        // Simple heuristic: if next token starts an expression on same or next token
        if (peek().span.start.line == kw.span.start.line ||
            check(TokenKind::IntLiteral) || check(TokenKind::FloatLiteral) ||
            check(TokenKind::StringLiteral) || check(TokenKind::Identifier) ||
            check(TokenKind::KwTrue) || check(TokenKind::KwFalse) ||
            check(TokenKind::LParen) || check(TokenKind::LBracket) ||
            check(TokenKind::Minus) || check(TokenKind::Bang)) {
            stmt->value = parseExpr();
        }
    }
    match(TokenKind::Semicolon);
    stmt->span = SourceSpan{kw.span.fileId, kw.span.start, previous().span.end};
    return stmt;
}

std::unique_ptr<IfStmt> Parser::parseIfStmt() {
    const Token& kw = previous();
    auto stmt = std::make_unique<IfStmt>();
    stmt->condition = parseExpr();
    stmt->thenBranch = parseBlock();
    if (match(TokenKind::KwElse)) {
        if (match(TokenKind::KwIf)) {
            stmt->elseBranch = parseIfStmt();
        } else {
            stmt->elseBranch = parseBlock();
        }
    }
    stmt->span = SourceSpan{kw.span.fileId, kw.span.start, previous().span.end};
    return stmt;
}

std::unique_ptr<WhileStmt> Parser::parseWhileStmt() {
    const Token& kw = previous();
    auto stmt = std::make_unique<WhileStmt>();
    stmt->condition = parseExpr();
    stmt->body = parseBlock();
    stmt->span = SourceSpan{kw.span.fileId, kw.span.start, previous().span.end};
    return stmt;
}

std::unique_ptr<Expr> Parser::parseExpr() {
    return parseAssignment();
}

std::unique_ptr<Expr> Parser::parseAssignment() {
    auto expr = parseLogicOr();
    if (!expr) return nullptr;
    if (match(TokenKind::Equal)) {
        auto val = parseAssignment();
        auto assign = std::make_unique<AssignExpr>();
        assign->span = SourceSpan{expr->span.fileId, expr->span.start, val ? val->span.end : previous().span.end};
        assign->target = std::move(expr);
        assign->value = std::move(val);
        return assign;
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseLogicOr() {
    auto expr = parseLogicAnd();
    while (match(TokenKind::PipePipe)) {
        std::string op = previous().lexeme;
        auto right = parseLogicAnd();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseLogicAnd() {
    auto expr = parseEquality();
    while (match(TokenKind::AmpAmp)) {
        std::string op = previous().lexeme;
        auto right = parseEquality();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseEquality() {
    auto expr = parseComparison();
    while (match(TokenKind::EqualEqual) || match(TokenKind::BangEqual)) {
        std::string op = previous().lexeme;
        auto right = parseComparison();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseComparison() {
    auto expr = parseTerm();
    while (match(TokenKind::Less) || match(TokenKind::LessEqual) ||
           match(TokenKind::Greater) || match(TokenKind::GreaterEqual)) {
        std::string op = previous().lexeme;
        auto right = parseTerm();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseTerm() {
    auto expr = parseFactor();
    while (match(TokenKind::Plus) || match(TokenKind::Minus)) {
        std::string op = previous().lexeme;
        auto right = parseFactor();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseFactor() {
    auto expr = parseUnary();
    while (match(TokenKind::Star) || match(TokenKind::Slash) || match(TokenKind::Percent)) {
        std::string op = previous().lexeme;
        auto right = parseUnary();
        auto bin = std::make_unique<BinaryExpr>();
        bin->op = std::move(op);
        bin->span = SourceSpan{expr->span.fileId, expr->span.start, right ? right->span.end : previous().span.end};
        bin->left = std::move(expr);
        bin->right = std::move(right);
        expr = std::move(bin);
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parseUnary() {
    if (match(TokenKind::Bang) || match(TokenKind::Minus) || match(TokenKind::KwAwait)) {
        const Token& opTok = previous();
        auto operand = parseUnary();
        auto un = std::make_unique<UnaryExpr>();
        un->op = opTok.lexeme;
        un->span = SourceSpan{opTok.span.fileId, opTok.span.start, operand ? operand->span.end : opTok.span.end};
        un->operand = std::move(operand);
        return un;
    }
    return parsePostfix();
}

std::unique_ptr<Expr> Parser::parsePostfix() {
    auto expr = parsePrimary();
    if (!expr) return nullptr;

    while (true) {
        if (match(TokenKind::LParen)) {
            auto call = std::make_unique<CallExpr>();
            call->callee = std::move(expr);
            if (!check(TokenKind::RParen)) {
                do {
                    auto arg = parseExpr();
                    if (arg) {
                        call->args.push_back(std::move(arg));
                    }
                } while (match(TokenKind::Comma));
            }
            const Token& rparen = consume(TokenKind::RParen, "ATTO-E2030", "Expected ')' after call arguments");
            call->span = SourceSpan{call->callee->span.fileId, call->callee->span.start, rparen.span.end};
            expr = std::move(call);
        } else if (match(TokenKind::Dot)) {
            const Token& memberTok = consume(TokenKind::Identifier, "ATTO-E2031", "Expected member identifier after '.'");
            auto mem = std::make_unique<MemberExpr>();
            mem->span = SourceSpan{expr->span.fileId, expr->span.start, memberTok.span.end};
            mem->object = std::move(expr);
            mem->member = memberTok.lexeme;
            expr = std::move(mem);
        } else if (match(TokenKind::LBracket)) {
            auto idxExpr = parseExpr();
            const Token& rbr = consume(TokenKind::RBracket, "ATTO-E2032", "Expected ']' after index expression");
            auto idx = std::make_unique<IndexExpr>();
            idx->span = SourceSpan{expr->span.fileId, expr->span.start, rbr.span.end};
            idx->object = std::move(expr);
            idx->index = std::move(idxExpr);
            expr = std::move(idx);
        } else {
            break;
        }
    }
    return expr;
}

std::unique_ptr<Expr> Parser::parsePrimary() {
    if (match(TokenKind::IntLiteral)) {
        auto lit = std::make_unique<LiteralExpr>();
        lit->literalKind = LiteralKind::Int;
        lit->value = previous().literalValue;
        lit->span = previous().span;
        return lit;
    }
    if (match(TokenKind::FloatLiteral)) {
        auto lit = std::make_unique<LiteralExpr>();
        lit->literalKind = LiteralKind::Float;
        lit->value = previous().literalValue;
        lit->span = previous().span;
        return lit;
    }
    if (match(TokenKind::StringLiteral)) {
        auto lit = std::make_unique<LiteralExpr>();
        lit->literalKind = LiteralKind::String;
        lit->value = previous().literalValue;
        lit->span = previous().span;
        return lit;
    }
    if (match(TokenKind::KwTrue) || match(TokenKind::KwFalse)) {
        auto lit = std::make_unique<LiteralExpr>();
        lit->literalKind = LiteralKind::Bool;
        lit->value = previous().lexeme;
        lit->span = previous().span;
        return lit;
    }
    if (match(TokenKind::Identifier)) {
        auto id = std::make_unique<IdentExpr>();
        id->name = previous().lexeme;
        id->span = previous().span;
        return id;
    }
    if (match(TokenKind::LParen)) {
        auto inner = parseExpr();
        consume(TokenKind::RParen, "ATTO-E2033", "Expected ')' after parenthesized expression");
        return inner;
    }
    if (match(TokenKind::LBracket)) {
        const Token& lbr = previous();
        auto arr = std::make_unique<ArrayExpr>();
        if (!check(TokenKind::RBracket)) {
            do {
                auto elem = parseExpr();
                if (elem) {
                    arr->elements.push_back(std::move(elem));
                }
            } while (match(TokenKind::Comma));
        }
        const Token& rbr = consume(TokenKind::RBracket, "ATTO-E2034", "Expected ']' closing array literal");
        arr->span = SourceSpan{lbr.span.fileId, lbr.span.start, rbr.span.end};
        return arr;
    }

    diag_.error("ATTO-E2035", "Expected expression, found '" + peek().lexeme + "'", peek().span);
    advance();
    return nullptr;
}

std::unique_ptr<ProgramNode> Parser::parseProgram() {
    auto program = std::make_unique<ProgramNode>();

    if (check(TokenKind::KwApp)) {
        program->appDecl = parseAppDecl();
    }

    while (check(TokenKind::KwImport)) {
        auto imp = parseImportDecl();
        if (imp) {
            program->imports.push_back(std::move(*imp));
        }
    }

    while (!isAtEnd()) {
        size_t before = current_;
        if (check(TokenKind::KwFn) || check(TokenKind::KwAsync)) {
            auto fn = parseFnDecl();
            if (fn) {
                program->functions.push_back(std::move(*fn));
            }
        } else if (check(TokenKind::KwStruct) || check(TokenKind::KwClass)) {
            auto st = parseStructDecl();
            if (st) {
                program->structs.push_back(std::move(*st));
            }
        } else if (match(TokenKind::KwConst)) {
            auto c = parseLetOrConstStmt(true);
            if (c) {
                program->globals.push_back(std::move(c));
            }
        } else {
            diag_.error("ATTO-E2000", "Expected top-level declaration (fn, struct, class, const, import)", peek().span);
            synchronize();
        }
        if (current_ == before && !isAtEnd()) {
            advance();
        }
    }

    return program;
}

} // namespace atto
