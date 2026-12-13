#include "atto/Lexer.hpp"
#include <cctype>

namespace atto {

Lexer::Lexer(uint32_t fileId, const SourceManager& sm, DiagnosticsEngine& diag)
    : fileId_(fileId), sm_(sm), diag_(diag) {
    const SourceFile* file = sm_.getFile(fileId_);
    if (file) {
        src_ = file->content;
    }
}

bool Lexer::isAtEnd() const {
    return cursor_ >= src_.size();
}

char Lexer::peek(uint32_t lookahead) const {
    size_t idx = static_cast<size_t>(cursor_) + lookahead;
    if (idx >= src_.size()) {
        return '\0';
    }
    return src_[idx];
}

char Lexer::advance() {
    char c = peek();
    if (!isAtEnd()) {
        ++cursor_;
    }
    return c;
}

bool Lexer::match(char expected) {
    if (isAtEnd() || peek() != expected) {
        return false;
    }
    ++cursor_;
    return true;
}

SourceSpan Lexer::makeSpan(uint32_t startOffset, uint32_t endOffset) const {
    return SourceSpan{
        fileId_,
        sm_.getLocation(fileId_, startOffset),
        sm_.getLocation(fileId_, endOffset)
    };
}

void Lexer::skipWhitespaceAndComments() {
    while (!isAtEnd()) {
        char c = peek();
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
            advance();
        } else if (c == '/' && peek(1) == '/') {
            advance();
            advance();
            while (!isAtEnd() && peek() != '\n') {
                advance();
            }
        } else if (c == '/' && peek(1) == '*') {
            uint32_t commentStart = cursor_;
            advance();
            advance();
            int depth = 1;
            while (!isAtEnd() && depth > 0) {
                if (peek() == '/' && peek(1) == '*') {
                    advance();
                    advance();
                    ++depth;
                } else if (peek() == '*' && peek(1) == '/') {
                    advance();
                    advance();
                    --depth;
                } else {
                    advance();
                }
            }
            if (depth > 0) {
                diag_.error("ATTO-E1002", "Unterminated block comment", makeSpan(commentStart, cursor_));
            }
        } else {
            break;
        }
    }
}

Token Lexer::scanIdentifierOrKeyword() {
    uint32_t start = cursor_;
    while (!isAtEnd() && (std::isalnum(static_cast<unsigned char>(peek())) || peek() == '_')) {
        advance();
    }
    std::string_view text = src_.substr(start, cursor_ - start);
    TokenKind kind = lookupKeyword(text).value_or(TokenKind::Identifier);
    return Token{kind, std::string(text), "", makeSpan(start, cursor_)};
}

Token Lexer::scanNumber() {
    uint32_t start = cursor_;
    bool isFloat = false;
    while (!isAtEnd() && std::isdigit(static_cast<unsigned char>(peek()))) {
        advance();
    }
    if (peek() == '.' && std::isdigit(static_cast<unsigned char>(peek(1)))) {
        isFloat = true;
        advance(); // '.'
        while (!isAtEnd() && std::isdigit(static_cast<unsigned char>(peek()))) {
            advance();
        }
    }
    std::string text(src_.substr(start, cursor_ - start));
    return Token{
        isFloat ? TokenKind::FloatLiteral : TokenKind::IntLiteral,
        text,
        text,
        makeSpan(start, cursor_)
    };
}

Token Lexer::scanString() {
    uint32_t start = cursor_;
    advance(); // opening '"'
    std::string value;
    bool terminated = false;
    while (!isAtEnd()) {
        char c = advance();
        if (c == '"') {
            terminated = true;
            break;
        }
        if (c == '\n') {
            diag_.error("ATTO-E1003", "Unterminated string literal before newline", makeSpan(start, cursor_));
            return Token{TokenKind::Invalid, std::string(src_.substr(start, cursor_ - start)), "", makeSpan(start, cursor_)};
        }
        if (c == '\\') {
            if (isAtEnd()) {
                break;
            }
            char esc = advance();
            switch (esc) {
                case 'n': value.push_back('\n'); break;
                case 't': value.push_back('\t'); break;
                case 'r': value.push_back('\r'); break;
                case '"': value.push_back('"'); break;
                case '\\': value.push_back('\\'); break;
                default:
                    diag_.warning("ATTO-W1001", std::string("Unknown escape sequence '\\") + esc + "'", makeSpan(cursor_ - 2, cursor_));
                    value.push_back(esc);
                    break;
            }
        } else {
            value.push_back(c);
        }
    }
    if (!terminated) {
        diag_.error("ATTO-E1003", "Unterminated string literal", makeSpan(start, cursor_));
        return Token{TokenKind::Invalid, std::string(src_.substr(start, cursor_ - start)), "", makeSpan(start, cursor_)};
    }
    return Token{
        TokenKind::StringLiteral,
        std::string(src_.substr(start, cursor_ - start)),
        value,
        makeSpan(start, cursor_)
    };
}

std::vector<Token> Lexer::tokenize() {
    std::vector<Token> tokens;
    while (true) {
        skipWhitespaceAndComments();
        if (isAtEnd()) {
            tokens.push_back(Token{TokenKind::Eof, "", "", makeSpan(cursor_, cursor_)});
            break;
        }

        uint32_t start = cursor_;
        char c = peek();

        if (std::isalpha(static_cast<unsigned char>(c)) || c == '_') {
            tokens.push_back(scanIdentifierOrKeyword());
            continue;
        }

        if (std::isdigit(static_cast<unsigned char>(c))) {
            tokens.push_back(scanNumber());
            continue;
        }

        if (c == '"') {
            tokens.push_back(scanString());
            continue;
        }

        advance();
        TokenKind kind = TokenKind::Invalid;
        switch (c) {
            case '+': kind = TokenKind::Plus; break;
            case '*': kind = TokenKind::Star; break;
            case '/': kind = TokenKind::Slash; break;
            case '%': kind = TokenKind::Percent; break;
            case '(': kind = TokenKind::LParen; break;
            case ')': kind = TokenKind::RParen; break;
            case '{': kind = TokenKind::LBrace; break;
            case '}': kind = TokenKind::RBrace; break;
            case '[': kind = TokenKind::LBracket; break;
            case ']': kind = TokenKind::RBracket; break;
            case ',': kind = TokenKind::Comma; break;
            case ':': kind = TokenKind::Colon; break;
            case ';': kind = TokenKind::Semicolon; break;
            case '.': kind = TokenKind::Dot; break;
            case '-':
                kind = match('>') ? TokenKind::Arrow : TokenKind::Minus;
                break;
            case '=':
                kind = match('=') ? TokenKind::EqualEqual : TokenKind::Equal;
                break;
            case '!':
                kind = match('=') ? TokenKind::BangEqual : TokenKind::Bang;
                break;
            case '<':
                kind = match('=') ? TokenKind::LessEqual : TokenKind::Less;
                break;
            case '>':
                kind = match('=') ? TokenKind::GreaterEqual : TokenKind::Greater;
                break;
            case '&':
                if (match('&')) {
                    kind = TokenKind::AmpAmp;
                } else {
                    diag_.error("ATTO-E1001", "Unexpected character '&' (expected '&&')", makeSpan(start, cursor_));
                }
                break;
            case '|':
                if (match('|')) {
                    kind = TokenKind::PipePipe;
                } else {
                    diag_.error("ATTO-E1001", "Unexpected character '|' (expected '||')", makeSpan(start, cursor_));
                }
                break;
            default:
                diag_.error("ATTO-E1001", std::string("Unexpected character '") + c + "'", makeSpan(start, cursor_));
                break;
        }

        tokens.push_back(Token{
            kind,
            std::string(src_.substr(start, cursor_ - start)),
            "",
            makeSpan(start, cursor_)
        });
    }
    return tokens;
}

} // namespace atto
