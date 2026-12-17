add_library(atto_frontend STATIC
  src/SourceManager.cpp
  src/Diagnostics.cpp
  src/Token.cpp
  src/Lexer.cpp
  src/Ast.cpp
  src/Parser.cpp
)

target_include_directories(atto_frontend
  PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

target_compile_features(atto_frontend PUBLIC cxx_std_20)

add_library(atto_codegen STATIC
  src/LLVMIRGenerator.cpp
)

target_include_directories(atto_codegen
  PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

target_link_libraries(atto_codegen PUBLIC atto_frontend)
target_compile_features(atto_codegen PUBLIC cxx_std_20)

if(ATTO_ENABLE_LLVM)
  llvm_map_components_to_libnames(ATTO_LLVM_LIBS Core Support BitWriter IRReader)
  target_include_directories(atto_codegen PRIVATE ${LLVM_INCLUDE_DIRS})
  target_link_libraries(atto_codegen PRIVATE ${ATTO_LLVM_LIBS})
  target_compile_definitions(atto_codegen PUBLIC ATTO_HAS_LLVM=1)
endif()

add_executable(attoc
  src/main.cpp
)

target_link_libraries(attoc PRIVATE atto_frontend atto_codegen)
target_compile_features(attoc PRIVATE cxx_std_20)

if(ATTO_BUILD_TESTS)
  find_package(GTest QUIET)
  add_executable(atto_tests tests/test_compiler.cpp)
  target_link_libraries(atto_tests PRIVATE atto_frontend atto_codegen)
  if(GTest_FOUND)
    target_link_libraries(atto_tests PRIVATE GTest::gtest_main)
    target_compile_definitions(atto_tests PRIVATE ATTO_USE_GTEST=1)
  endif()
  add_test(NAME AttoCompilerTests COMMAND atto_tests)
  set_tests_properties(AttoCompilerTests PROPERTIES
    WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}"
  )
endif()
