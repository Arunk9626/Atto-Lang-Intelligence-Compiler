#include "atto/Diagnostics.hpp"
#include <iomanip>
#include <sstream>

namespace atto {

std::string jsonEscape(std::string_view input) {
    std::ostringstream oss;
    for (unsigned char c : input) {
        switch (c) {
            case '"': oss << "\\\""; break;
            case '\\': oss << "\\\\"; break;
            case '\b': oss << "\\b"; break;
            case '\f': oss << "\\f"; break;
            case '\n': oss << "\\n"; break;
            case '\r': oss << "\\r"; break;
            case '\t': oss << "\\t"; break;
            default:
                if (c < 0x20) {
                    oss << "\\u" << std::hex << std::setw(4) << std::setfill('0') << static_cast<int>(c);
                } else {
                    oss << static_cast<char>(c);
                }
        }
    }
    return oss.str();
}

void DiagnosticsEngine::report(DiagnosticSeverity severity, std::string code, std::string message, SourceSpan span) {
    diagnostics_.push_back(Diagnostic{
        severity,
        std::move(code),
        std::move(message),
        span
    });
}

void DiagnosticsEngine::error(std::string code, std::string message, SourceSpan span) {
    report(DiagnosticSeverity::Error, std::move(code), std::move(message), span);
}

void DiagnosticsEngine::warning(std::string code, std::string message, SourceSpan span) {
    report(DiagnosticSeverity::Warning, std::move(code), std::move(message), span);
}

void DiagnosticsEngine::note(std::string code, std::string message, SourceSpan span) {
    report(DiagnosticSeverity::Note, std::move(code), std::move(message), span);
}

bool DiagnosticsEngine::hasErrors() const {
    for (const auto& d : diagnostics_) {
        if (d.severity == DiagnosticSeverity::Error) {
            return true;
        }
    }
    return false;
}

size_t DiagnosticsEngine::errorCount() const {
    size_t count = 0;
    for (const auto& d : diagnostics_) {
        if (d.severity == DiagnosticSeverity::Error) {
            ++count;
        }
    }
    return count;
}

static std::string_view severityLabel(DiagnosticSeverity s) {
    switch (s) {
        case DiagnosticSeverity::Error: return "error";
        case DiagnosticSeverity::Warning: return "warning";
        case DiagnosticSeverity::Note: return "note";
    }
    return "error";
}

std::string DiagnosticsEngine::formatText(const SourceManager& sm) const {
    std::ostringstream oss;
    for (const auto& d : diagnostics_) {
        const SourceFile* file = sm.getFile(d.span.fileId);
        std::string path = file ? file->path : "<unknown>";
        oss << path << ":" << d.span.start.line << ":" << d.span.start.column
            << ": " << severityLabel(d.severity) << " [" << d.code << "]: "
            << d.message << "\n";
        std::string lineText = sm.getLineText(d.span.fileId, d.span.start.line);
        if (!lineText.empty()) {
            oss << "  " << d.span.start.line << " | " << lineText << "\n";
            oss << "    | ";
            for (uint32_t i = 1; i < d.span.start.column; ++i) {
                oss << ' ';
            }
            uint32_t width = (d.span.end.line == d.span.start.line && d.span.end.column > d.span.start.column)
                ? (d.span.end.column - d.span.start.column)
                : 1;
            for (uint32_t i = 0; i < width; ++i) {
                oss << '^';
            }
            oss << "\n";
        }
    }
    return oss.str();
}

std::string DiagnosticsEngine::toJson(const SourceManager& sm) const {
    std::ostringstream oss;
    oss << "[";
    for (size_t i = 0; i < diagnostics_.size(); ++i) {
        if (i > 0) oss << ",";
        const auto& d = diagnostics_[i];
        const SourceFile* file = sm.getFile(d.span.fileId);
        std::string path = file ? file->path : "<unknown>";
        oss << "{\"severity\":\"" << severityLabel(d.severity) << "\","
            << "\"code\":\"" << jsonEscape(d.code) << "\","
            << "\"message\":\"" << jsonEscape(d.message) << "\","
            << "\"file\":\"" << jsonEscape(path) << "\","
            << "\"line\":" << d.span.start.line << ","
            << "\"column\":" << d.span.start.column << ","
            << "\"endLine\":" << d.span.end.line << ","
            << "\"endColumn\":" << d.span.end.column << "}";
    }
    oss << "]";
    return oss.str();
}

} // namespace atto
