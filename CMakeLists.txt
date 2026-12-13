cmake_minimum_required(VERSION 3.20)
project(AttoLang VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

option(ATTO_ENABLE_LLVM "Enable LLVM 18 backend integration (Milestone 5+)" OFF)
option(ATTO_BUILD_TESTS "Build AttoLang compiler test suite" ON)

if(MSVC)
  add_compile_options(/W4 /permissive- /utf-8)
else()
  add_compile_options(-Wall -Wextra -Wpedantic)
endif()

if(ATTO_ENABLE_LLVM)
  find_package(LLVM 18.1 CONFIG REQUIRED)
  message(STATUS "Found LLVM ${LLVM_PACKAGE_VERSION} at ${LLVM_DIR}")
  add_definitions(${LLVM_DEFINITIONS})
endif()

if(ATTO_BUILD_TESTS)
  enable_testing()
endif()

add_subdirectory(compiler)
