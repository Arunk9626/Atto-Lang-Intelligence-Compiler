#pragma once

#include "atto/SourceManager.hpp"
#include <string>
#include <vector>

namespace atto {

enum class DiagnosticSeverity {
    Error,
    Warning,
    Note
};

struct Diagnostic {
    DiagnosticSeverity severity = DiagnosticSeverity::Error;
    std::string code;
    std::string message;
    SourceSpan span;
};

class DiagnosticsEngine {
public:
    void report(DiagnosticSeverity severity, std::string code, std::string message, SourceSpan span);
    void error(std::string code, std::string message, SourceSpan span);
    void warning(std::string code, std::string message, SourceSpan span);
    void note(std::string code, std::string message, SourceSpan span);

    bool hasErrors() const;
    size_t errorCount() const;
    const std::vector<Diagnostic>& diagnostics() const { return diagnostics_; }

    std::string formatText(const SourceManager& sm) const;
    std::string toJson(const SourceManager& sm) const;

private:
    std::vector<Diagnostic> diagnostics_;
};

std::string jsonEscape(std::string_view input);

} // namespace atto
