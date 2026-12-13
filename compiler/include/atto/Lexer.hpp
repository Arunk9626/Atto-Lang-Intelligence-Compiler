#pragma once

#include "atto/Diagnostics.hpp"
#include "atto/SourceManager.hpp"
#include "atto/Token.hpp"
#include <string_view>
#include <vector>

namespace atto {

class Lexer {
public:
    Lexer(uint32_t fileId, const SourceManager& sm, DiagnosticsEngine& diag);

    std::vector<Token> tokenize();

private:
    uint32_t fileId_;
    const SourceManager& sm_;
    DiagnosticsEngine& diag_;
    std::string_view src_;
    uint32_t cursor_ = 0;

    bool isAtEnd() const;
    char peek(uint32_t lookahead = 0) const;
    char advance();
    bool match(char expected);

    SourceSpan makeSpan(uint32_t startOffset, uint32_t endOffset) const;
    void skipWhitespaceAndComments();
    Token scanIdentifierOrKeyword();
    Token scanNumber();
    Token scanString();
};

} // namespace atto
