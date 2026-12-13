#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace atto {

struct SourceLocation {
    uint32_t line = 1;
    uint32_t column = 1;
    uint32_t offset = 0;
};

struct SourceSpan {
    uint32_t fileId = 0;
    SourceLocation start;
    SourceLocation end;
};

struct SourceFile {
    uint32_t id = 0;
    std::string path;
    std::string content;
    std::vector<uint32_t> lineOffsets;
};

class SourceManager {
public:
    uint32_t addBuffer(std::string path, std::string content);
    std::optional<uint32_t> loadFile(const std::string& path, std::string& errorOut);

    const SourceFile* getFile(uint32_t fileId) const;
    SourceLocation getLocation(uint32_t fileId, uint32_t offset) const;
    std::string getLineText(uint32_t fileId, uint32_t line) const;
    std::string_view slice(uint32_t fileId, uint32_t startOffset, uint32_t endOffset) const;

private:
    std::vector<SourceFile> files_;
    static std::vector<uint32_t> computeLineOffsets(std::string_view content);
};

} // namespace atto
