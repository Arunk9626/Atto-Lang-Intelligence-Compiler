#include "atto/Token.hpp"
#include "atto/Diagnostics.hpp"
#include <sstream>
#include <unordered_map>

namespace atto {

std::string_view tokenKindName(TokenKind kind) {
    switch (kind) {
        case TokenKind::Eof: return "Eof";
        case TokenKind::Invalid: return "Invalid";
        case TokenKind::Identifier: return "Identifier";
        case TokenKind::IntLiteral: return "IntLiteral";
        case TokenKind::FloatLiteral: return "FloatLiteral";
        case TokenKind::StringLiteral: return "StringLiteral";
        case TokenKind::KwApp: return "KwApp";
        case TokenKind::KwFn: return "KwFn";
        case TokenKind::KwLet: return "KwLet";
        case TokenKind::KwConst: return "KwConst";
        case TokenKind::KwReturn: return "KwReturn";
        case TokenKind::KwIf: return "KwIf";
        case TokenKind::KwElse: return "KwElse";
        case TokenKind::KwWhile: return "KwWhile";
        case TokenKind::KwFor: return "KwFor";
        case TokenKind::KwIn: return "KwIn";
        case TokenKind::KwStruct: return "KwStruct";
        case TokenKind::KwClass: return "KwClass";
        case TokenKind::KwInterface: return "KwInterface";
        case TokenKind::KwTrait: return "KwTrait";
        case TokenKind::KwImpl: return "KwImpl";
        case TokenKind::KwImport: return "KwImport";
        case TokenKind::KwModule: return "KwModule";
        case TokenKind::KwAsync: return "KwAsync";
        case TokenKind::KwAwait: return "KwAwait";
        case TokenKind::KwTrue: return "KwTrue";
        case TokenKind::KwFalse: return "KwFalse";
        case TokenKind::KwVoid: return "KwVoid";
        case TokenKind::KwInt: return "KwInt";
        case TokenKind::KwFloat: return "KwFloat";
        case TokenKind::KwBool: return "KwBool";
        case TokenKind::KwString: return "KwString";
        case TokenKind::Plus: return "Plus";
        case TokenKind::Minus: return "Minus";
        case TokenKind::Star: return "Star";
        case TokenKind::Slash: return "Slash";
        case TokenKind::Percent: return "Percent";
        case TokenKind::Equal: return "Equal";
        case TokenKind::EqualEqual: return "EqualEqual";
        case TokenKind::Bang: return "Bang";
        case TokenKind::BangEqual: return "BangEqual";
        case TokenKind::Less: return "Less";
        case TokenKind::LessEqual: return "LessEqual";
        case TokenKind::Greater: return "Greater";
        case TokenKind::GreaterEqual: return "GreaterEqual";
        case TokenKind::AmpAmp: return "AmpAmp";
        case TokenKind::PipePipe: return "PipePipe";
        case TokenKind::Arrow: return "Arrow";
        case TokenKind::LParen: return "LParen";
        case TokenKind::RParen: return "RParen";
        case TokenKind::LBrace: return "LBrace";
        case TokenKind::RBrace: return "RBrace";
        case TokenKind::LBracket: return "LBracket";
        case TokenKind::RBracket: return "RBracket";
        case TokenKind::Comma: return "Comma";
        case TokenKind::Colon: return "Colon";
        case TokenKind::Semicolon: return "Semicolon";
        case TokenKind::Dot: return "Dot";
    }
    return "Unknown";
}

std::optional<TokenKind> lookupKeyword(std::string_view text) {
    static const std::unordered_map<std::string_view, TokenKind> keywords = {
        {"app", TokenKind::KwApp},
        {"fn", TokenKind::KwFn},
        {"let", TokenKind::KwLet},
        {"const", TokenKind::KwConst},
        {"return", TokenKind::KwReturn},
        {"if", TokenKind::KwIf},
        {"else", TokenKind::KwElse},
        {"while", TokenKind::KwWhile},
        {"for", TokenKind::KwFor},
        {"in", TokenKind::KwIn},
        {"struct", TokenKind::KwStruct},
        {"class", TokenKind::KwClass},
        {"interface", TokenKind::KwInterface},
        {"trait", TokenKind::KwTrait},
        {"impl", TokenKind::KwImpl},
        {"import", TokenKind::KwImport},
        {"module", TokenKind::KwModule},
        {"async", TokenKind::KwAsync},
        {"await", TokenKind::KwAwait},
        {"true", TokenKind::KwTrue},
        {"false", TokenKind::KwFalse},
        {"Void", TokenKind::KwVoid},
        {"Int", TokenKind::KwInt},
        {"Float", TokenKind::KwFloat},
        {"Bool", TokenKind::KwBool},
        {"String", TokenKind::KwString},
    };
    auto it = keywords.find(text);
    if (it != keywords.end()) {
        return it->second;
    }
    return std::nullopt;
}

std::string tokenToJson(const Token& token) {
    std::ostringstream oss;
    oss << "{\"kind\":\"" << tokenKindName(token.kind) << "\","
        << "\"lexeme\":\"" << jsonEscape(token.lexeme) << "\","
        << "\"literal\":\"" << jsonEscape(token.literalValue) << "\","
        << "\"line\":" << token.span.start.line << ","
        << "\"column\":" << token.span.start.column << ","
        << "\"endLine\":" << token.span.end.line << ","
        << "\"endColumn\":" << token.span.end.column << "}";
    return oss.str();
}

} // namespace atto
