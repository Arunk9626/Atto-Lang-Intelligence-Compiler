CXX ?= g++
CXXFLAGS := -std=c++20 -O2 -Wall -Wextra -Wpedantic -Iinclude
BUILD_DIR := build

LIB_SRCS := src/SourceManager.cpp src/Diagnostics.cpp src/Token.cpp src/Lexer.cpp src/Ast.cpp src/Parser.cpp src/LLVMIRGenerator.cpp
LIB_OBJS := $(patsubst src/%.cpp,$(BUILD_DIR)/%.o,$(LIB_SRCS))

.PHONY: all test clean

all: $(BUILD_DIR)/attoc $(BUILD_DIR)/atto_tests

$(BUILD_DIR):
	mkdir -p $(BUILD_DIR)

$(BUILD_DIR)/%.o: src/%.cpp | $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(BUILD_DIR)/attoc: $(LIB_OBJS) src/main.cpp | $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) $(LIB_OBJS) src/main.cpp -o $@

$(BUILD_DIR)/atto_tests: $(LIB_OBJS) tests/test_compiler.cpp | $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) $(LIB_OBJS) tests/test_compiler.cpp -o $@

test: $(BUILD_DIR)/atto_tests $(BUILD_DIR)/attoc
	./$(BUILD_DIR)/atto_tests

clean:
	rm -rf $(BUILD_DIR)
