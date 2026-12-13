#pragma once

#include "atto/SourceManager.hpp"
#include <optional>
#include <string>
#include <string_view>

namespace atto {

enum class TokenKind {
    // End & Error
    Eof,
    Invalid,

    // Identifiers & Literals
    Identifier,
    IntLiteral,
    FloatLiteral,
    StringLiteral,

    // Keywords
    KwApp,
    KwFn,
    KwLet,
    KwConst,
    KwReturn,
    KwIf,
    KwElse,
    KwWhile,
    KwFor,
    KwIn,
    KwStruct,
    KwClass,
    KwInterface,
    KwTrait,
    KwImpl,
    KwImport,
    KwModule,
    KwAsync,
    KwAwait,
    KwTrue,
    KwFalse,

    // Built-in Type Keywords
    KwVoid,
    KwInt,
    KwFloat,
    KwBool,
    KwString,

    // Operators
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    Equal,
    EqualEqual,
    Bang,
    BangEqual,
    Less,
    LessEqual,
    Greater,
    GreaterEqual,
    AmpAmp,
    PipePipe,
    Arrow,

    // Delimiters
    LParen,
    RParen,
    LBrace,
    RBrace,
    LBracket,
    RBracket,
    Comma,
    Colon,
    Semicolon,
    Dot
};

struct Token {
    TokenKind kind = TokenKind::Invalid;
    std::string lexeme;
    std::string literalValue;
    SourceSpan span;
};

std::string_view tokenKindName(TokenKind kind);
std::optional<TokenKind> lookupKeyword(std::string_view text);
std::string tokenToJson(const Token& token);

} // namespace atto
