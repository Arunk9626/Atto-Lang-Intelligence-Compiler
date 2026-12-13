#include "atto/SourceManager.hpp"
#include <algorithm>
#include <fstream>
#include <sstream>

namespace atto {

std::vector<uint32_t> SourceManager::computeLineOffsets(std::string_view content) {
    std::vector<uint32_t> offsets{0};
    for (uint32_t i = 0; i < static_cast<uint32_t>(content.size()); ++i) {
        if (content[i] == '\n') {
            offsets.push_back(i + 1);
        }
    }
    return offsets;
}

uint32_t SourceManager::addBuffer(std::string path, std::string content) {
    uint32_t id = static_cast<uint32_t>(files_.size());
    SourceFile file;
    file.id = id;
    file.path = std::move(path);
    file.lineOffsets = computeLineOffsets(content);
    file.content = std::move(content);
    files_.push_back(std::move(file));
    return id;
}

std::optional<uint32_t> SourceManager::loadFile(const std::string& path, std::string& errorOut) {
    std::ifstream in(path, std::ios::in | std::ios::binary);
    if (!in) {
        errorOut = "Could not open source file: " + path;
        return std::nullopt;
    }
    std::ostringstream ss;
    ss << in.rdbuf();
    return addBuffer(path, ss.str());
}

const SourceFile* SourceManager::getFile(uint32_t fileId) const {
    if (fileId >= files_.size()) {
        return nullptr;
    }
    return &files_[fileId];
}

SourceLocation SourceManager::getLocation(uint32_t fileId, uint32_t offset) const {
    const SourceFile* file = getFile(fileId);
    if (!file) {
        return SourceLocation{};
    }
    uint32_t clamped = std::min(offset, static_cast<uint32_t>(file->content.size()));
    const auto& offsets = file->lineOffsets;
    auto it = std::upper_bound(offsets.begin(), offsets.end(), clamped);
    uint32_t lineIndex = static_cast<uint32_t>(std::distance(offsets.begin(), it)) - 1;
    uint32_t lineStart = offsets[lineIndex];
    return SourceLocation{
        lineIndex + 1,
        (clamped - lineStart) + 1,
        clamped
    };
}

std::string SourceManager::getLineText(uint32_t fileId, uint32_t line) const {
    const SourceFile* file = getFile(fileId);
    if (!file || line == 0 || line > file->lineOffsets.size()) {
        return "";
    }
    uint32_t start = file->lineOffsets[line - 1];
    uint32_t end = (line < file->lineOffsets.size())
        ? file->lineOffsets[line] - 1
        : static_cast<uint32_t>(file->content.size());
    while (end > start && (file->content[end - 1] == '\r' || file->content[end - 1] == '\n')) {
        --end;
    }
    return file->content.substr(start, end - start);
}

std::string_view SourceManager::slice(uint32_t fileId, uint32_t startOffset, uint32_t endOffset) const {
    const SourceFile* file = getFile(fileId);
    if (!file || startOffset >= endOffset || startOffset >= file->content.size()) {
        return {};
    }
    uint32_t clampedEnd = std::min(endOffset, static_cast<uint32_t>(file->content.size()));
    return std::string_view(file->content).substr(startOffset, clampedEnd - startOffset);
}

} // namespace atto
